import '../../settings.js';
import { getReplyStyle, resolveQuotedForStyle, sendStyledReply } from '../services/reply-styler.js';
import { normalizeMediaMessageForDownload } from './media-download.js';
import fs from 'node:fs';
import path from 'node:path';
import axios from 'axios';
import chalk from 'chalk';
import { fileTypeFromBuffer } from 'file-type';
import PhoneNumber from 'awesome-phonenumber';
import * as botCtx from './context.js';
import * as coreMetrics from './metrics.js';
import * as coreLogger from './logger.js';
import { parseCommand, getPrefixConfig } from './prefix.js';
import { imageToWebp, videoToWebp, writeExif } from '../utils/exif.js';
import { isUrl, getGroupAdmins, generateMessageTag, getBuffer, getSizeMedia } from '../utils/helpers.js';
import { getAfk, removeAfk, formatDuration as formatAfkDuration } from '../services/afk.js';
import { initRpgUser } from '../services/progression.js';
import * as statusStore from '../services/status-store.js';
import * as antiDelCall from '../services/antidelete-anticall.js';
import * as pluginLoader from './plugins.js';
import * as stickerAudioSvc from '../services/sticker-audio.js';

const baileys = globalThis.__ASTA_BAILEYS__ || await import('./baileys.js');
if (!baileys) {
    throw new Error('Baileys v7 ESM namespace was not initialized.');
}
const { jidNormalizedUser, proto, getBinaryNodeChildren, getBinaryNodeChild, generateWAMessageContent, generateForwardMessageContent, prepareWAMessageMedia, delay, areJidsSameUser, extractMessageContent, generateMessageID, downloadContentFromMessage, generateWAMessageFromContent, jidDecode, generateWAMessage, toBuffer, getContentType, getDevice } = baileys;

const getOwnerNumbers = (sock) => {
    try {
        const fileOwners = botCtx.getSection('owner', sock);
        const mainFileOwners = botCtx.getMainSection('owner');
        const id = botCtx.getBotIdentity(sock);
        const list = [
            id.owner,
            id.number,
            botCtx.getMainOwner(),
            ...(Array.isArray(fileOwners) ? fileOwners : []),
            ...(Array.isArray(mainFileOwners) ? mainFileOwners : [])
        ];
        return [...new Set(list.map(v => String(v || '').replace(/[^0-9]/g, '')).filter(Boolean))];
    } catch {
        return [String(global.owner || '').replace(/[^0-9]/g, '')].filter(Boolean);
    }
};

global.lidMap = global.lidMap || {};
global.phoneToLidMap = global.phoneToLidMap || {};
global.lidNames = global.lidNames || {};

let _lidCacheHydrated = false;
let _lidSaveTimer = null;
const _indexedMetadataSet = new WeakSet();

const isLikelyLidNumber = (digits) => {
    const clean = String(digits || '').replace(/[^0-9]/g, '');
    if (!clean) return false;
    return clean.length > 14;
};

const hydrateLidCache = (sock) => {
    if (_lidCacheHydrated) return;
    _lidCacheHydrated = true;
    try {
        const stored = botCtx.getMainSection('lid_cache');
        if (stored && typeof stored === 'object') {
            if (stored.lidToPhone && typeof stored.lidToPhone === 'object') {
                for (const [k, v] of Object.entries(stored.lidToPhone)) {
                    if (k && v && !global.lidMap[k]) global.lidMap[k] = v;
                    if (k && v && !global.phoneToLidMap[v]) global.phoneToLidMap[v] = k;
                }
            }
            if (stored.phoneToLid && typeof stored.phoneToLid === 'object') {
                for (const [k, v] of Object.entries(stored.phoneToLid)) {
                    if (k && v && !global.phoneToLidMap[k]) global.phoneToLidMap[k] = v;
                    if (k && v && !global.lidMap[v]) global.lidMap[v] = k;
                }
            }
            if (stored.names && typeof stored.names === 'object') {
                for (const [k, v] of Object.entries(stored.names)) {
                    if (k && v && !global.lidNames[k]) global.lidNames[k] = v;
                }
            }
        }
    } catch (_) {}
};

const scheduleLidCacheSave = () => {
    if (_lidSaveTimer) return;
    _lidSaveTimer = setTimeout(() => {
        _lidSaveTimer = null;
        try {
            // Simpan di root store dan biarkan scheduler menyinkronkannya tanpa memblokir event loop
            const root = botCtx.getRootDb();
            if (!root.store) root.store = {};
            root.store.lid_cache = {
                lidToPhone: { ...global.lidMap },
                phoneToLid: { ...global.phoneToLidMap },
                names: { ...global.lidNames }
            };
        } catch (_) {}
    }, 60000);
    if (_lidSaveTimer.unref) _lidSaveTimer.unref();
};

const recordLidPair = (rawLid, rawPhone, displayName = '', sock = null) => {
    hydrateLidCache(sock);
    const lid = String(rawLid || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    const phone = String(rawPhone || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    let changed = false;

    if (lid && phone && lid !== phone && !isLikelyLidNumber(phone)) {
        if (global.lidMap[lid] !== phone) {
            global.lidMap[lid] = phone;
            changed = true;
        }
        if (global.phoneToLidMap[phone] !== lid) {
            global.phoneToLidMap[phone] = lid;
            changed = true;
        }
    }

    const cleanName = String(displayName || '').trim();
    if (cleanName && cleanName !== 'User') {
        if (phone && global.lidNames[phone] !== cleanName) {
            global.lidNames[phone] = cleanName;
            changed = true;
        }
        if (lid && global.lidNames[lid] !== cleanName) {
            global.lidNames[lid] = cleanName;
            changed = true;
        }
    }

    if (changed) scheduleLidCacheSave();
};

const ensureMetadataIndex = (metadata, sock = null) => {
    if (!metadata || typeof metadata !== 'object') return null;
    if (_indexedMetadataSet.has(metadata) && metadata._lidIdx) {
        return metadata._lidIdx;
    }
    hydrateLidCache(sock);
    const phoneToLid = new Map();
    const lidToPhone = new Map();

    const ownerLid = metadata.ownerLid || metadata.owner;
    const ownerPn = metadata.ownerPn || (metadata.ownerLid ? metadata.owner : '');
    if (ownerLid && ownerPn) recordLidPair(ownerLid, ownerPn, '', sock);

    const subjectOwnerLid = metadata.subjectOwnerLid || metadata.subjectOwner;
    const subjectOwnerPn = metadata.subjectOwnerPn || (metadata.subjectOwnerLid ? metadata.subjectOwner : '');
    if (subjectOwnerLid && subjectOwnerPn) recordLidPair(subjectOwnerLid, subjectOwnerPn, '', sock);

    const descOwnerLid = metadata.descOwnerLid || metadata.descOwner;
    const descOwnerPn = metadata.descOwnerPn || (metadata.descOwnerLid ? metadata.descOwner : '');
    if (descOwnerLid && descOwnerPn) recordLidPair(descOwnerLid, descOwnerPn, '', sock);

    const participants = metadata.participants;
    if (Array.isArray(participants)) {
        for (let i = 0; i < participants.length; i++) {
            const p = participants[i];
            if (!p || typeof p !== 'object') continue;
            let lid = '';
            let phone = '';

            const fields = [p.id, p.jid, p.lid, p.phoneNumber];
            for (let j = 0; j < fields.length; j++) {
                const rawF = fields[j];
                if (!rawF) continue;
                const str = String(rawF);
                const digits = str.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
                if (!digits) continue;
                if (str.includes('@lid')) {
                    lid = digits;
                } else if (str.includes('@s.whatsapp.net')) {
                    if (!isLikelyLidNumber(digits)) phone = digits;
                } else if (!str.includes('@') && digits.length > 5) {
                    if (!isLikelyLidNumber(digits)) phone = digits;
                }
            }

            if (lid && phone) {
                phoneToLid.set(phone, `${lid}@lid`);
                lidToPhone.set(lid, `${phone}@s.whatsapp.net`);
            }
            const pName = p.notify || p.name || p.verifiedName || '';
            if ((lid && phone) || (pName && (phone || lid))) {
                recordLidPair(lid, phone, pName, sock);
            }
        }
    }

    const idx = { phoneToLid, lidToPhone, admins: [] };
    if (Array.isArray(participants)) {
        for (let i = 0; i < participants.length; i++) {
            const p = participants[i];
            if (p && p.admin !== null && p.admin !== undefined) {
                if (p.jid) idx.admins.push(p.jid);
                if (p.id) idx.admins.push(p.id);
                if (p.lid) idx.admins.push(p.lid);
            }
        }
    }
    try {
        Object.defineProperty(metadata, '_lidIdx', { value: idx, enumerable: false, configurable: true });
        _indexedMetadataSet.add(metadata);
    } catch (_) {}
    return idx;
};

const recordLidMapping = (participants, metadata, sock = null) => {
    if (metadata && typeof metadata === 'object') {
        ensureMetadataIndex(metadata, sock);
        return;
    }
    if (Array.isArray(participants)) {
        ensureMetadataIndex({ participants }, sock);
    }
};

const resolvePhoneToLid = (phoneOrJid, metadata) => {
    hydrateLidCache();
    if (!phoneOrJid || typeof phoneOrJid !== 'string') return '';
    const cleanJid = phoneOrJid.split(':')[0];
    if (cleanJid.endsWith('@lid')) return cleanJid;
    const rawNum = cleanJid.split('@')[0].replace(/[^0-9]/g, '');
    if (!rawNum) return '';

    if (metadata?.participants) {
        const idx = ensureMetadataIndex(metadata);
        const hit = idx?.phoneToLid?.get(rawNum);
        if (hit) return hit;
    }

    if (global.phoneToLidMap && global.phoneToLidMap[rawNum]) {
        return global.phoneToLidMap[rawNum] + '@lid';
    }
    return '';
};

const resolveLidToPhone = (jid, metadata) => {
    hydrateLidCache();
    if (!jid || typeof jid !== 'string') return jid;
    const cleanJid = jid.split(':')[0];
    if (cleanJid.endsWith('@s.whatsapp.net')) return cleanJid;
    const rawNum = cleanJid.split('@')[0].replace(/[^0-9]/g, '');
    if (!rawNum) return cleanJid;

    if (metadata?.participants) {
        const idx = ensureMetadataIndex(metadata);
        const hit = idx?.lidToPhone?.get(rawNum);
        if (hit) return hit;
    }

    if (global.lidMap && global.lidMap[rawNum]) {
        return global.lidMap[rawNum] + '@s.whatsapp.net';
    }

    return cleanJid;
};

const isSenderOwner = (m, sock) => {
    if (!m) return false;
    if (m.key?.fromMe || m.fromMe) return true;
    if (m.isDeveloper) return true;

    const ownerNums = getOwnerNumbers(sock);
    const botNumberOnly = sock?.user?.id ? sock.decodeJid(sock.user.id).split(':')[0].replace(/[^0-9]/g, '') : '';
    const botLid = sock?.user?.lid ? sock.decodeJid(sock.user.lid).split(':')[0].replace(/[^0-9]/g, '') : '';

    const checkNumber = (raw) => {
        if (!raw) return false;
        const clean = String(raw).split(':')[0].replace(/[^0-9]/g, '');
        if (!clean) return false;
        if (botNumberOnly && clean === botNumberOnly) return true;
        if (botLid && clean === botLid) return true;
        if (ownerNums.includes(clean)) return true;
        if (global.lidMap && global.lidMap[clean]) {
            const mappedPhone = global.lidMap[clean];
            if (ownerNums.includes(mappedPhone) || (botNumberOnly && mappedPhone === botNumberOnly) || (botLid && mappedPhone === botLid)) return true;
        }
        return false;
    };

    if (checkNumber(m.sender)) return true;
    if (checkNumber(m.key?.participant)) return true;
    if (checkNumber(m.participant)) return true;

    if (m.metadata?.participants) {
        const idx = ensureMetadataIndex(m.metadata);
        const senderRaw = (m.sender || m.key?.participant || '').split(':')[0].replace(/[^0-9]/g, '');
        const resolved = idx?.lidToPhone?.get(senderRaw);
        if (resolved) {
            const pNum = resolved.split('@')[0].replace(/[^0-9]/g, '');
            if (ownerNums.includes(pNum) || (botNumberOnly && pNum === botNumberOnly) || (botLid && pNum === botLid)) return true;
        }
    }

    return false;
};

async function LoadDataBase(sock, m) {
	try {
		const botNumber = await sock.decodeJid(sock.user.id);
		const isNumber = x => typeof x === 'number' && !isNaN(x)
		const isBoolean = x => typeof x === 'boolean' && Boolean(x)

let setBot = global.db.settings
if (typeof setBot !== 'object') global.db.settings = {}
if (setBot) {
    if (!('autoread' in setBot)) setBot.autoread = false
    if (!('autotyping' in setBot)) setBot.autotyping = false
    if (!('isPublic' in setBot)) setBot.isPublic = true
    if (!('prefixMode' in setBot)) setBot.prefixMode = true
    if (!('audiomenu' in setBot) || typeof setBot.audiomenu === 'undefined' || setBot.audiomenu === null) setBot.audiomenu = true
    if (!('levelupNotif' in setBot) || typeof setBot.levelupNotif !== 'boolean') setBot.levelupNotif = false
} else {
    global.db.settings = {
        autoread: false,
        autotyping: false,
        isPublic: true,
        prefixMode: true,
        audiomenu: true,
        levelupNotif: false
    }
}
const isValidUserJid = m.sender && !m.sender.endsWith('@newsletter') && !m.sender.endsWith('@g.us') && !m.sender.includes('broadcast');
if (isValidUserJid) {
    let user = global.db.users[m.sender];
    if (typeof user !== 'object') global.db.users[m.sender] = {};
    if (!user) {
        global.db.users[m.sender] = {};
    }
    try {
        initRpgUser(global.db.users[m.sender]);
    } catch (e) {}
}
if (m.isGroup) {
  let group = global.db.groups[m.chat]
  if (typeof group !== 'object') global.db.groups[m.chat] = {}
  if (group) {
    if (!('welcome' in group)) group.welcome = false
    if (!('left' in group)) group.left = false
    if (!('welcomeMessage' in group)) group.welcomeMessage = ''
    if (!('leftMessage' in group)) group.leftMessage = ''
    if (!('antilink' in group)) group.antilink = false
    if (!('antilink2' in group)) group.antilink2 = false
    if (!('antilinkWa' in group)) group.antilinkWa = false
    if (!('antilinkAll' in group)) group.antilinkAll = false
    if (!('antihidetag' in group)) group.antihidetag = false
    if (!('antibadword' in group)) group.antibadword = false
    if (!('antiswgc' in group)) group.antiswgc = false
    if (!('antiswgc_kick' in group)) group.antiswgc_kick = false
    if (!('antitagsw' in group)) group.antitagsw = false
    if (!('antitagswkick' in group)) group.antitagswkick = false
    if (!('autoOpen' in group)) group.autoOpen = false
    if (!('autoOpenTime' in group)) group.autoOpenTime = '06:00'
    if (!('autoClose' in group)) group.autoClose = false
    if (!('autoCloseTime' in group)) group.autoCloseTime = '00:00'
    if (!('mute' in group)) group.mute = false
    if (!('antisticker' in group)) group.antisticker = false
    if (!('antidocument' in group)) group.antidocument = false
    if (!('antivirtex' in group)) group.antivirtex = false
    if (!('antispam' in group)) group.antispam = false
    if (!('antijudol' in group)) group.antijudol = false
    if (!('antiphising' in group)) group.antiphising = false
    if (!('slowmode' in group)) group.slowmode = 0
    if (!('levelupNotif' in group)) group.levelupNotif = false
  } else {
    global.db.groups[m.chat] = {
        welcome: false,
        left: false,
        welcomeMessage: '',
        leftMessage: '',
        antilink: false,
        antilink2: false,
        antilinkWa: false,
        antilinkAll: false,
        antihidetag: false,
        antibadword: false,
        antiswgc: false,
        antiswgc_kick: false,
        antitagsw: false,
        antitagswkick: false,
        autoOpen: false,
        autoOpenTime: '06:00',
        autoClose: false,
        autoCloseTime: '00:00',
        mute: false,
        antisticker: false,
        antidocument: false,
        antivirtex: false,
        antispam: false,
        antijudol: false,
        antiphising: false,
        slowmode: 0,
        levelupNotif: false
    }
  }
}

	} catch (e) {
		throw e;
	}
}


async function Solving(sock, store) {
    return botCtx.runWithBotContext(sock, async () => {
    sock.public = global.db.settings.isPublic;

	sock.decodeJid = (jid) => {
		if (!jid) return jid
		if (/:\d+@/gi.test(jid)) {
			let decode = jidDecode(jid) || {}
			return decode.user && decode.server && decode.user + '@' + decode.server || jid
		} else return jid
	}

    if (sock.user) {
        const bPhone = sock.user.id ? sock.decodeJid(sock.user.id).split(':')[0].replace(/[^0-9]/g, '') : '';
        const bLid = sock.user.lid ? sock.decodeJid(sock.user.lid).split(':')[0].replace(/[^0-9]/g, '') : '';
        if (bPhone && bLid) {
            global.lidMap = global.lidMap || {};
            global.lidMap[bLid] = bPhone;
        }
    }


	sock.getName = async (jid, withoutContact = false) => {
		try {
			const id = sock.decodeJid(jid);
			if (id.endsWith('@g.us')) {
				const groupInfo = store.contacts[id] || await sock.groupMetadata(id).catch(_ => ({})) || {};
				return groupInfo.subject || groupInfo.name || PhoneNumber('+' + id.replace('@g.us', '')).getNumber('international');
			} else {
				if (id === '0@s.whatsapp.net') return 'WhatsApp';
				const contactInfo = store.contacts[id] || {};
				return withoutContact ? '' : contactInfo.name || contactInfo.verifiedName || contactInfo.notify || PhoneNumber('+' + id.replace('@s.whatsapp.net', '')).getNumber('international');
			}
		} catch {
			return jid.split('@')[0];
		}
	}

	sock.sendContactV2 = async (jid, kon, desk = "Developer Bot", quoted = '', opts = {}) => {
let list = []
const ownerName = botCtx.getBotIdentity(sock).namaOwner || global.namaOwner
for (let i of kon) {
list.push({
displayName: ownerName,
  vcard: 'BEGIN:VCARD\n' +
    'VERSION:3.0\n' +
    `N:;${ownerName};;;\n` +
    `FN:${ownerName}\n` +
    'ORG:null\n' +
    'TITLE:\n' +
    `item1.TEL;waid=${i}:${i}\n` +
    'item1.X-ABLabel:Ponsel\n' +
    `X-WA-BIZ-DESCRIPTION:${desk}\n` +
    `X-WA-BIZ-NAME:${ownerName}\n` +
    'END:VCARD'
})
}
sock.sendMessage(jid, { contacts: { displayName: `${list.length} Kontak`, contacts: list }, ...opts }, { quoted })
}

	sock.sendContact = async (jid, kon, quoted = '', opts = {}) => {
		let list = []
		for (let i of kon) {
			list.push({
				displayName: await sock.getName(i + '@s.whatsapp.net'),
				vcard: `BEGIN:VCARD\nVERSION:3.0\nN:${await sock.getName(i + '@s.whatsapp.net')}\nFN:${await sock.getName(i + '@s.whatsapp.net')}\nitem1.TEL;waid=${i}:${i}\nitem1.X-ABLabel:Ponsel\nitem2.ADR:;;Indonesia;;;;\nitem2.X-ABLabel:Region\nEND:VCARD`
			})
		}
		sock.sendMessage(jid, { contacts: { displayName: `${list.length} Kontak`, contacts: list }, ...opts }, { quoted })
	}

	sock.profilePictureUrl = async (jid, type = 'image', timeoutMs) => {
		try {
			const result = await sock.query({
				tag: 'iq',
				attrs: {
					target: jidNormalizedUser(jid),
					to: '@s.whatsapp.net',
					type: 'get',
					xmlns: 'w:profile:picture'
				},
				content: [{
					tag: 'picture',
					attrs: {
						type, query: 'url'
					},
				}]
			}, timeoutMs);
			const child = getBinaryNodeChild(result, 'picture');
			return child?.attrs?.url;
		} catch {
			return null;
		}
	}

	sock.setStatus = (status) => {
		sock.query({
			tag: 'iq',
			attrs: {
				to: '@s.whatsapp.net',
				type: 'set',
				xmlns: 'status',
			},
			content: [{
				tag: 'status',
				attrs: {},
				content: Buffer.from(status, 'utf-8')
			}]
		})
		return status
	}

	sock.sendFileUrl = async (jid, url, caption, quoted, options = {}) => {
		const quotedOptions = { quoted }
		async function getFileUrl(res, mime) {
			if (mime && mime.includes('gif')) {
				return sock.sendMessage(jid, { video: res.data, caption: caption, gifPlayback: true, ...options }, quotedOptions);
			} else if (mime && mime === 'application/pdf') {
				return sock.sendMessage(jid, { document: res.data, mimetype: 'application/pdf', caption: caption, ...options }, quotedOptions);
			} else if (mime && mime.includes('image')) {
				return sock.sendMessage(jid, { image: res.data, caption: caption, ...options }, quotedOptions);
			} else if (mime && mime.includes('video')) {
				return sock.sendMessage(jid, { video: res.data, caption: caption, mimetype: 'video/mp4', ...options }, quotedOptions);
			} else if (mime && mime.includes('webp') && !/.jpg|.jpeg|.png/.test(url)) {
				return sock.sendAsSticker(jid, res.data, quoted, options);
			} else if (mime && mime.includes('audio')) {
				return sock.sendMessage(jid, { audio: res.data, mimetype: 'audio/mpeg', ...options }, quotedOptions);
			} else {
				return sock.sendMessage(jid, { document: res.data, mimetype: mime, fileName: url.split('/').pop(), caption: caption, ...options }, quotedOptions);
			}
		}

		try {
			const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 30000 });
			let mime = res.headers['content-type'];
			if (!mime || mime.includes('octet-stream')) {
				const fileType = await fileTypeFromBuffer(res.data);
				mime = fileType ? fileType.mime : 'application/octet-stream';
			}
			const hasil = await getFileUrl(res, mime);
			return hasil
		} catch (error) {
			throw new Error(`Failed to download file: ${error.message}`);
		}
	}

	sock.sendTextMentions = async (jid, text, quoted, options = {}) => sock.sendMessage(jid, { text: text, mentions: [...text.matchAll(/@(\d{0,16})/g)].map(v => v[1] + '@s.whatsapp.net'), ...options }, { quoted })

	sock.sendAsSticker = async (jid, path, quoted, options = {}) => {
		const buff = Buffer.isBuffer(path) ? path : /^data:.*?\/.*?;base64,/i.test(path) ? Buffer.from(path.split`,`[1], 'base64') : /^https?:\/\//.test(path) ? await (await getBuffer(path)) : fs.existsSync(path) ? fs.readFileSync(path) : Buffer.alloc(0);
		let buffer;
		let isFile = false;
		if (options && (options.packname || options.author)) {
			buffer = await writeExif(buff, options);
			isFile = typeof buffer === 'string';
		} else {
			buffer = await videoToWebp(buff);
		}
		await sock.sendMessage(jid, { sticker: isFile ? { url: buffer } : buffer, ...options }, { quoted });
		if (isFile && fs.existsSync(buffer)) {
			try { await fs.promises.unlink(buffer); } catch (e) {}
		}
		return buff;
	}

	sock.downloadMediaMessage = async (message) => {
		try {
			const normalized = normalizeMediaMessageForDownload(message);
			if (!normalized?.node || !normalized.mediaType) {
				throw new Error('Struktur pesan bukan media yang dapat diunduh atau wrapper View-Once tidak memiliki payload media.');
			}
			const rawMediaKey = normalized.node.mediaKey;
			let mediaKey = null;
			if (Buffer.isBuffer(rawMediaKey)) mediaKey = rawMediaKey;
			else if (rawMediaKey instanceof Uint8Array) mediaKey = Buffer.from(rawMediaKey);
			else if (Array.isArray(rawMediaKey)) mediaKey = Buffer.from(rawMediaKey);
			else if (rawMediaKey && rawMediaKey.type === 'Buffer' && Array.isArray(rawMediaKey.data)) mediaKey = Buffer.from(rawMediaKey.data);
			else if (rawMediaKey && typeof rawMediaKey === 'object') {
				const keys = Object.keys(rawMediaKey);
				if (keys.length > 0 && keys.every((k) => /^\d+$/.test(k))) {
					const arr = new Uint8Array(keys.length);
					for (let i = 0; i < keys.length; i += 1) arr[i] = Number(rawMediaKey[i]) & 0xff;
					mediaKey = Buffer.from(arr);
				}
			}
			else if (typeof rawMediaKey === 'string' && rawMediaKey.length > 0) mediaKey = Buffer.from(rawMediaKey, 'base64');
			if (!mediaKey?.length) {
				throw new Error('mediaKey kosong/tidak tersedia. Untuk View-Once, sesi tertaut mungkin hanya menerima stub dari server WhatsApp; media tidak dapat didekripsi tanpa key asli.');
			}
			const mediaNode = { ...normalized.node, mediaKey };
			const stream = await downloadContentFromMessage(mediaNode, normalized.mediaType);
			const chunks = [];
			for await (const chunk of stream) chunks.push(Buffer.from(chunk));
			const buffer = Buffer.concat(chunks);
			if (!buffer.length) throw new Error('Stream media berhasil dibuka tetapi tidak menghasilkan byte.');
			return buffer;
		} catch (error) {
			throw new Error(`Failed to download media: ${error.message}`);
		}
	}

	sock.downloadAndSaveMediaMessage = async (message, filename, attachExtension = true) => {
		const buffer = await sock.downloadMediaMessage(message);
		const type = await fileTypeFromBuffer(buffer) || { ext: 'bin' };
		const tmpDir = path.join(process.cwd(), 'tmp');
		if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
		const trueFileName = attachExtension ? path.join(tmpDir, `${filename ? filename : Date.now()}.${type.ext}`) : filename;
		await fs.promises.writeFile(trueFileName, buffer);
		return trueFileName;
	}

	sock.getFile = async (PATH, save) => {
		let res;
		let filename;
		let data = Buffer.isBuffer(PATH) ? PATH :
				   /^data:.*?\/.*?;base64,/i.test(PATH) ? Buffer.from(PATH.split`,`[1], 'base64') :
				   /^https?:\/\//.test(PATH) ? await (res = await getBuffer(PATH)) :
				   fs.existsSync(PATH) ? (filename = PATH, fs.readFileSync(PATH)) :
				   typeof PATH === 'string' ? PATH : Buffer.alloc(0)

		let type = await fileTypeFromBuffer(data) || { mime: 'application/octet-stream', ext: 'bin' }
		const tmpDir = path.join(process.cwd(), 'tmp');
		if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
		filename = path.join(tmpDir, new Date * 1 + '.' + type.ext)
		if (data && save) await fs.promises.writeFile(filename, data)
		return {
			res,
			filename,
			size: await getSizeMedia(data),
			...type,
			data
		}
	}

	sock.sendMedia = async (jid, path, fileName = '', caption = '', quoted = '', options = {}) => {
		const { mime, data, filename } = await sock.getFile(path, true);
		const isWebpSticker = options.asSticker || /webp/.test(mime);
		let type = 'document', mimetype = mime, pathFile = filename;

		if (isWebpSticker) {
			const media = { mimetype: mime, data };
			const id = botCtx.getBotIdentity(sock);
			pathFile = await writeExif(media, {
				packname: options.packname || id.packname || global.packname,
				author: options.author || id.namaOwner || global.namaOwner,
				categories: options.categories || [],
			})
			await fs.promises.unlink(filename);
			type = 'sticker';
			mimetype = 'image/webp';
		} else if (/image|video|audio/.test(mime)) {
			type = mime.split('/')[0];
			mimetype = type == 'video' ? 'video/mp4' : type == 'audio' ? 'audio/mpeg' : mime
		}

		let anu = await sock.sendMessage(jid, { [type]: { url: pathFile }, caption, mimetype, fileName, ...options }, { quoted, ...options });
		await fs.promises.unlink(pathFile);
		return anu;
	}

	sock.appendResponseMessage = async (m, text) => {
		let apb = await generateWAMessage(m.chat, { text, mentions: m.mentionedJid }, { userJid: sock.user.id, quoted: m.quoted && m.quoted.fakeObj });
		apb.key = m.key
		apb.key.id = [...Array(32)].map(() => '0123456789ABCDEF'[Math.floor(Math.random() * 16)]).join('');
		apb.key.fromMe = areJidsSameUser(m.sender, sock.user.id);
		if (m.isGroup) apb.participant = m.sender;
		sock.ev.emit('messages.upsert', {
			...m,
			messages: [proto.WebMessageInfo.create(apb)],
			type: 'append'
		});
	}

	return sock
    });
}

async function Serialize(sock, msg, store) {
    const botNumber = sock.decodeJid(sock.user.id);
    const botrunning = global.owner + '@s.whatsapp.net';
    if (!msg) return msg
    const m = { ...msg };

    if (sock.user) {
        const bPhone = sock.user.id ? sock.decodeJid(sock.user.id).split(':')[0].replace(/[^0-9]/g, '') : '';
        const bLid = sock.user.lid ? sock.decodeJid(sock.user.lid).split(':')[0].replace(/[^0-9]/g, '') : '';
        if (bPhone && bLid) {
            recordLidPair(bLid, bPhone, sock.user.name || global.botname || '', sock);
        }
    }

    if (m.key) {
        m.id = m.key.id
        m.chat = m.key.remoteJid
        m.fromMe = m.key.fromMe
        m.isBaileys = m.id ? (m.id.startsWith('BAE5') && m.id.length === 16) : false

        m.isBot = ['HSK', 'BAE', 'B1E', '3EB0', 'B24E', 'WA'].some(a => m.id.startsWith(a) && [12, 16, 20, 22, 40].includes(m.id.length)) || /(.)\1{5,}|[^a-zA-Z0-9]|[^0-9A-F]/.test(m.id) || false

        m.isGroup = m.chat.endsWith('@g.us')
        const rawSenderJid = sock.decodeJid(m.fromMe && sock.user.id || m.key.participant || m.chat || '')
        m.rawSender = rawSenderJid
        m.sender = rawSenderJid
        m.senderLid = rawSenderJid.endsWith('@lid') ? rawSenderJid : ''

        const altPart = m.key.participantAlt || m.participantPn || m.key.remoteJidAlt || ''
        if (altPart && rawSenderJid) {
            if (rawSenderJid.endsWith('@lid') && altPart.includes('@s.whatsapp.net')) {
                recordLidPair(rawSenderJid, altPart, m.pushName || '', sock);
                m.senderLid = rawSenderJid;
            } else if (altPart.endsWith('@lid') && rawSenderJid.includes('@s.whatsapp.net')) {
                recordLidPair(altPart, rawSenderJid, m.pushName || '', sock);
                m.senderLid = sock.decodeJid(altPart);
            }
        }

        if (m.isGroup) {
            try {
                m.metadata = sock.safeGroupMetadata ? await sock.safeGroupMetadata(m.chat) : await sock.groupMetadata(m.chat);
            } catch {
                m.metadata = {};
            }

            if (m.metadata?.participants) {
                recordLidMapping(m.metadata.participants, m.metadata, sock);
            }

            if (!m.senderLid) {
                m.senderLid = resolvePhoneToLid(m.sender, m.metadata);
            }

            if (m.metadata.addressingMode === 'lid' || (m.sender && m.sender.endsWith('@lid')) || (m.key.participant && m.key.participant.endsWith('@lid'))) {
                const resolvedSender = resolveLidToPhone(m.sender || m.key.participant, m.metadata);
                if (resolvedSender && !resolvedSender.endsWith('@lid')) {
                    m.key.participant = m.sender = resolvedSender;
                }
            }
        } else {
            m.rawChat = m.chat;
            if (!m.senderLid) {
                m.senderLid = resolvePhoneToLid(m.sender, null);
            }
            const altDm = (m.key?.remoteJidAlt && String(m.key.remoteJidAlt).includes('@s.whatsapp.net'))
                ? sock.decodeJid(m.key.remoteJidAlt)
                : '';
            if (m.sender && m.sender.endsWith('@lid')) {
                const resolvedPm = altDm || resolveLidToPhone(m.sender, null);
                if (resolvedPm && !resolvedPm.endsWith('@lid')) {
                    m.sender = resolvedPm;
                }
            }
            if (m.chat && m.chat.endsWith('@lid')) {
                const resolvedChat = altDm || resolveLidToPhone(m.chat, null);
                if (resolvedChat && !resolvedChat.endsWith('@lid')) {
                    m.chat = resolvedChat;
                    m.key.remoteJid = resolvedChat;
                }
            }
        }

        if (m.pushName && m.pushName !== 'User') {
            recordLidPair(m.senderLid, m.sender, m.pushName, sock);
        }

        if (m.isGroup) {
            const idx = ensureMetadataIndex(m.metadata, sock);
            const admins = idx?.admins || [];
            m.admins = admins;
            const checkAdmin = (jid, list) => {
                const cleanJid = String(jid || '').split(':')[0];
                if (!cleanJid) return false;
                const jidDigits = cleanJid.split('@')[0].replace(/[^0-9]/g, '');
                const mappedLid = cleanJid.endsWith('@s.whatsapp.net')
                    ? (idx?.phoneToLid?.get(jidDigits) || (global.phoneToLidMap?.[jidDigits] ? `${global.phoneToLidMap[jidDigits]}@lid` : ''))
                    : '';
                const mappedPhone = cleanJid.endsWith('@lid')
                    ? (idx?.lidToPhone?.get(jidDigits) || (global.lidMap?.[jidDigits] ? `${global.lidMap[jidDigits]}@s.whatsapp.net` : ''))
                    : '';
                return list.some(x => {
                    const cleanX = String(x || '').split(':')[0];
                    if (!cleanX) return false;
                    return cleanX === cleanJid ||
                        (mappedLid && cleanX === mappedLid) ||
                        (mappedPhone && cleanX === mappedPhone);
                });
            };
            m.isAdmin = checkAdmin(m.sender, m.admins)
            m.isBotAdmin = checkAdmin(botNumber, m.admins)
            m.participant = m.key.participant || ""
        }

        const ownerNums = getOwnerNumbers(sock);
        const senderNumOnly = (m.sender || '').split(':')[0].replace(/[^0-9]/g, '');
        const botNumOnly = botNumber.split(':')[0].replace(/[^0-9]/g, '');
        const botLidOnly = sock?.user?.lid ? sock.decodeJid(sock.user.lid).split(':')[0].replace(/[^0-9]/g, '') : '';
        const mappedSenderNum = global.lidMap ? global.lidMap[senderNumOnly] : null;
        const isBotSender = m.fromMe || m.key.fromMe || (botNumOnly && senderNumOnly === botNumOnly) || (botLidOnly && senderNumOnly === botLidOnly) || (mappedSenderNum && (mappedSenderNum === botNumOnly || mappedSenderNum === botLidOnly));
        m.isDeveloper = isBotSender || ownerNums.includes(senderNumOnly) || (mappedSenderNum && ownerNums.includes(mappedSenderNum)) ? true : false;
    }

    if (m.message) {
        try {
            stickerAudioSvc.recordIncomingAudioSticker(m);
        } catch (_) {}
        if (m.message.deviceSentMessage?.message) {
            m.message = m.message.deviceSentMessage.message;
        }
        if (m.message.ephemeralMessage?.message) {
            m.message = m.message.ephemeralMessage.message;
        }
        m.type = getContentType(m.message) || Object.keys(m.message)[0]
        m.msg = (/viewOnceMessage|viewOnceMessageV2|viewOnceMessageV2Extension|spoilerMessage|audioStickerMessage|editedMessage|ephemeralMessage|documentWithCaptionMessage/i.test(m.type) && m.message[m.type]?.message
            ? m.message[m.type].message[getContentType(m.message[m.type].message)]
            : (extractMessageContent(m.message[m.type]) || m.message[m.type]))

        let interactiveData = {}

        if (m.msg?.interactiveResponseMessage?.paramsJson) {
            try {
                interactiveData = JSON.parse(m.msg.interactiveResponseMessage.paramsJson)
            } catch (e) {
                interactiveData = {}
            }
        }

        if (m.msg?.nativeFlowResponseMessage?.paramsJson) {
            try {
                const nativeParams = JSON.parse(m.msg.nativeFlowResponseMessage.paramsJson)
                interactiveData = { ...interactiveData, ...nativeParams }
            } catch (e) {
            }
        }

        m.interactive = interactiveData

        m.body = m.message?.conversation ||
                 m.msg?.text ||
                 m.msg?.conversation ||
                 m.msg?.caption ||
                 m.msg?.selectedButtonId ||
                 m.msg?.singleSelectReply?.selectedRowId ||
                 m.msg?.selectedId ||
                 m.msg?.contentText ||
                 m.msg?.selectedDisplayText ||
                 m.msg?.title ||
                 m.msg?.name ||
                 m.msg?.description ||
                 ''

		m.mentionedJid = (m.msg?.contextInfo?.mentionedJid || []).map(j => resolveLidToPhone(j, m.metadata));
 		m.text = m.msg?.text ||
                  m.msg?.caption ||
                  m.message?.conversation ||
                  m.msg?.contentText ||
                  m.msg?.selectedDisplayText ||
                  m.msg?.title ||
                  m.msg?.description ||
                  '';

        m.prefix = ''
        m.command = m.body ? m.body.trim().split(/ +/).shift() : ''
        m.args = m.body ? m.body.trim().split(/ +/).slice(1).filter(a => a) : []

        m.device = getDevice(m.id)
        m.expiration = m.msg?.contextInfo?.expiration || 0

        m.timestamp = (typeof m.messageTimestamp === 'number'
            ? m.messageTimestamp
            : m.messageTimestamp?.low
            ? m.messageTimestamp.low
            : m.messageTimestamp?.high) || m.msg.timestampMs * 1000

        m.isMedia = !!m.msg?.mimetype || !!m.msg?.thumbnailDirectPath || !!m.msg?.jpegThumbnail
        if (m.isMedia) {
            m.mime = m.msg?.mimetype
            m.size = m.msg?.fileLength
            m.height = m.msg?.height || ''
            m.width = m.msg?.width || ''
            if (/webp/i.test(m.mime)) {
                m.isAnimated = m.msg?.isAnimated
            }
        }

        m.quoted = m.msg?.contextInfo?.quotedMessage || null
        if (m.quoted) {
            const rawQuotedSnapshot = { ...m.msg.contextInfo.quotedMessage };
            if (m.msg?.contextInfo?.participant) {
                m.msg.contextInfo.participant = resolveLidToPhone(m.msg.contextInfo.participant, m.metadata);
            }

            m.quoted._rawQuotedMessage = rawQuotedSnapshot
            m.quoted.isViewOnce = Boolean(
                rawQuotedSnapshot.viewOnceMessage ||
                rawQuotedSnapshot.viewOnceMessageV2 ||
                rawQuotedSnapshot.viewOnceMessageV2Extension ||
                rawQuotedSnapshot.spoilerMessage ||
                rawQuotedSnapshot.ephemeralMessage?.message?.viewOnceMessage ||
                rawQuotedSnapshot.ephemeralMessage?.message?.viewOnceMessageV2 ||
                rawQuotedSnapshot.ephemeralMessage?.message?.viewOnceMessageV2Extension
            )
            m.quoted.message = extractMessageContent(m.msg?.contextInfo?.quotedMessage) || rawQuotedSnapshot
            m.quoted.type = getContentType(m.quoted.message) || (m.quoted.message && typeof m.quoted.message === 'object' ? Object.keys(m.quoted.message)[0] : '') || ''
            m.quoted.id = m.msg.contextInfo.stanzaId
            m.quoted.device = getDevice(m.quoted.id)
            m.quoted.chat = m.msg.contextInfo.remoteJid || m.chat

            m.quoted.isBot = m.quoted.id ?
                ['HSK', 'BAE', 'B1E', '3EB0', 'B24E', 'WA'].some(a => m.quoted.id.startsWith(a) && [12, 16, 20, 22, 40].includes(m.quoted.id.length)) ||
                /(.)\1{5,}|[^a-zA-Z0-9]|[^0-9A-F]/.test(m.quoted.id) : false

            m.quoted.sender = sock.decodeJid(m.msg.contextInfo.participant)
            m.quoted.fromMe = m.quoted.sender === sock.decodeJid(sock.user.id)
            m.quoted.text = m.quoted.caption || m.quoted.conversation || m.quoted.contentText || m.quoted.selectedDisplayText || m.quoted.title || m.quoted.description || ''
            m.quoted.msg = extractMessageContent(m.quoted.message[m.quoted.type]) || m.quoted.message[m.quoted.type]
            m.quoted.mentionedJid = (m.quoted?.msg?.contextInfo?.mentionedJid || []).map(j => resolveLidToPhone(j, m.metadata))

            m.quoted.body = m.quoted.msg?.text ||
                           m.quoted.msg?.caption ||
                           m.quoted?.message?.conversation ||
                           m.quoted.msg?.selectedButtonId ||
                           m.quoted.msg?.singleSelectReply?.selectedRowId ||
                           m.quoted.msg?.selectedId ||
                           m.quoted.msg?.contentText ||
                           m.quoted.msg?.selectedDisplayText ||
                           m.quoted.msg?.title ||
                           m.quoted?.msg?.name ||
                           m.quoted.msg?.description ||
                           ''

			m.getQuotedObj = async () => {
				if (!m.quoted.id) return false
				let q = await store.loadMessage(m.chat, m.quoted.id, sock)
				return await Serialize(sock, q, store)
			}

            m.quoted.key = {
                remoteJid: m.msg?.contextInfo?.remoteJid || m.chat,
                participant: m.quoted.sender,
                fromMe: areJidsSameUser(sock.decodeJid(m.msg?.contextInfo?.participant), sock.decodeJid(sock?.user?.id)),
                id: m.msg?.contextInfo?.stanzaId,
            }

            m.quoted.isGroup = m.quoted.chat.endsWith('@g.us')
            m.quoted.mentions = m.quoted.msg?.contextInfo?.mentionedJid || []

            m.quoted.prefix = ''
            m.quoted.command = m.quoted.body ? m.quoted.body.trim().split(/ +/).shift() : ''
            m.quoted.isMedia = !!m.quoted.msg?.mimetype || !!m.quoted.msg?.thumbnailDirectPath || !!m.quoted.msg?.jpegThumbnail

            if (m.quoted.isMedia) {
                m.quoted.mime = m.quoted.msg?.mimetype
                m.quoted.size = m.quoted.msg?.fileLength
                m.quoted.height = m.quoted.msg?.height || ''
                m.quoted.width = m.quoted.msg?.width || ''
                if (/webp/i.test(m.quoted.mime)) {
                    m.quoted.isAnimated = m?.quoted?.msg?.isAnimated || false
                }
            }

            m.quoted.fakeObj = proto.WebMessageInfo.create({
                key: {
                    remoteJid: m.quoted.chat,
                    fromMe: m.quoted.fromMe,
                    id: m.quoted.id,
                },
                message: m.quoted,
                ...(m.isGroup ? { participant: m.quoted.sender } : {}),
            })

            m.quoted.download = () => sock.downloadMediaMessage(m.quoted)
            m.quoted.delete = () => {
                sock.sendMessage(m.quoted.chat, {
                    delete: {
                        remoteJid: m.quoted.chat,
                        fromMe: m.isBotAdmin ? false : true,
                        id: m.quoted.id,
                        participant: m.quoted.sender,
                    },
                })
            }
        }
    }

    m.download = () => sock.downloadMediaMessage(m)

    m.copy = () => Serialize(sock, proto.WebMessageInfo.create(m))

    m.react = (u) => sock.sendMessage(m.chat, { react: { text: u, key: m.key }})

    m.reply = async (content, options = {}) => {
        const activeReplyStyle = getReplyStyle(global.db?.settings);
        const defaultQuoted = resolveQuotedForStyle(activeReplyStyle, { m, botname: global.botname || 'ASTA' });
        const { quoted = defaultQuoted, chat = m.chat, caption = '', ...validate } = options;
        const extractMentions = (txt) => [...txt.matchAll(/@(\d{1,16})/g)].map(v => v[1] + '@s.whatsapp.net');

        if (typeof content === 'object') {
            return sock.sendMessage(chat, content, { ...validate, quoted })
        } else if (typeof content === 'string') {
            try {
                if (/^https?:\/\//.test(content)) {
                    let mime = '';
                    try {
                        const headRes = await axios.head(content, { timeout: 10000 });
                        mime = headRes.headers?.['content-type'] || '';
                    } catch (_) {}
                    if (!mime || /octet-stream/i.test(mime)) {
                        const probeRes = await axios.get(content, {
                            responseType: 'arraybuffer',
                            timeout: 15000,
                            headers: { Range: 'bytes=0-4095' }
                        });
                        mime = probeRes.headers?.['content-type'] || (await fileTypeFromBuffer(probeRes.data))?.mime || '';
                    }
                    if (/gif|image|video|audio|pdf/i.test(mime)) {
                        return sock.sendFileUrl(chat, content, caption, quoted, validate)
                    } else {
                        return sock.sendMessage(chat, {
                            text: content,
                            mentions: extractMentions(content),
                            ...validate
                        }, { quoted })
                    }
                } else if (!options.quoted && Object.keys(validate).length === 0) {
                    return sendStyledReply(sock, chat, content, {
                        mentions: extractMentions(content),
                        m,
                        settings: global.db?.settings
                    });
                } else {
                    return sock.sendMessage(chat, {
                        text: content,
                        mentions: extractMentions(content),
                        ...validate
                    }, quoted ? { quoted } : {})
                }
            } catch (e) {
                return sock.sendMessage(chat, {
                    text: content,
                    mentions: extractMentions(content),
                    ...validate
                }, { quoted })
            }
        }
    }

    m.pushName = m.pushName || m.verifiedBizName || 'User'

    return m
}


export {
  getOwnerNumbers,
  isSenderOwner,
  recordLidMapping,
  recordLidPair,
  LoadDataBase,
  Solving,
  Serialize,
  hydrateLidCache,
  resolveLidToPhone,
  resolvePhoneToLid,
  isLikelyLidNumber
};

export default {
  getOwnerNumbers,
  isSenderOwner,
  recordLidMapping,
  recordLidPair,
  LoadDataBase,
  Solving,
  Serialize,
  hydrateLidCache,
  resolveLidToPhone,
  resolvePhoneToLid,
  isLikelyLidNumber
};
