import '../../../settings.js';
import './menu.js';
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import chalk from 'chalk';
import moment from 'moment-timezone';
import axios from 'axios';
import * as botCtx from '../../core/context.js';
import { uploadUniversalTourl } from '../../services/uploader.js';
import * as amEngine from '../../services/am-engine.js';
import * as chSender from '../../services/channel-sender.js';
import * as chessPvpCached from '../../services/chess-pvp.js';
import * as stlyModCached from '../../services/stickerly.js';
import { LoadDataBase } from '../../core/serializer.js';
import DataBase from '../../core/database.js';
import * as pluginLoader from '../../core/plugins.js';
import * as prefixMgr from '../../core/prefix.js';
import * as cardReply from '../../services/card-reply.js';
import { runCommandPipeline } from '../../core/middleware.js';
import * as interaction from '../../core/interaction.js';
import * as menuRenderer from '../../services/menu-renderer.js';
import * as customReactSvc from '../../services/custom-react.js';
import { toBoldSans, toSmallCaps, toMono } from '../../utils/formatter.js';
import { buildPluginContext } from '../../core/context-builder.js';
import { sendStyledReply } from '../../services/reply-styler.js';

const database = new DataBase();
const loadOwners = (sock) => {
    try {
        const owners = botCtx.getSection("owner", sock);
        return Array.isArray(owners) ? owners : [];
    } catch {
        return [];
    }
};

const resolveTargetNumber = (raw, m) => {
    if (!raw) return '';
    let clean = String(raw).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    if (!clean) return '';
    if (global.lidMap && global.lidMap[clean]) {
        return global.lidMap[clean];
    }
    if (m?.metadata?.participants) {
        for (const p of m.metadata.participants) {
            const fields = [p.id, p.jid, p.lid, p.phoneNumber].filter(Boolean).map(x => String(x).split('@')[0].split(':')[0].replace(/[^0-9]/g, ''));
            if (fields.includes(clean)) {
                for (const f of [p.jid, p.id, p.phoneNumber, p.lid].filter(Boolean)) {
                    const str = String(f);
                    if (str.includes('@s.whatsapp.net')) {
                        const phone = str.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
                        if (phone) {
                            if (global.lidMap) global.lidMap[clean] = phone;
                            return phone;
                        }
                    }
                }
                for (const f of [p.jid, p.id, p.phoneNumber, p.lid].filter(Boolean)) {
                    const str = String(f);
                    if (!str.includes('@lid')) {
                        const phone = str.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
                        if (phone && phone !== clean) {
                            if (global.lidMap) global.lidMap[clean] = phone;
                            return phone;
                        }
                    }
                }
            }
        }
    }
    return clean;
};

const getTargetNumber = (m, fallbackText) => {
    const raw = m?.mentionedJid?.[0] || m?.quoted?.sender || fallbackText || '';
    return resolveTargetNumber(raw, m);
};

const getSenderNumber = (m) => resolveTargetNumber(m?.sender || m?.key?.participant || '', m);

async function uploadToCDN(buffer, mimeType) {
    try {
        const res = await uploadUniversalTourl(buffer, mimeType);
        if (res && res.url) return res.url;
        return null;
    } catch (e) {
        console.error('[Upload CDN Error]', e.message);
        return null;
    }
}

function loadBadwords(sock) {
    try {
        const data = botCtx.getSection('badwords', sock);
        return (data && Array.isArray(data.words)) ? data : { words: [] };
    } catch (e) {
        return { words: [] };
    }
}

function saveBadwords(data, sock) {
    botCtx.setSection('badwords', data, sock);
}

const getValidCommands = () => pluginLoader.getValidCommands();
const getValidCommandsSet = () => (pluginLoader.getValidCommandsSet ? pluginLoader.getValidCommandsSet() : new Set(pluginLoader.getValidCommands()));
const handler = async (sock, m, chatUpdate, store) => {
    return botCtx.runWithBotContext(sock, async () => {
    try {
        await LoadDataBase(sock, m)
        const botNumber = await sock.decodeJid(sock.user.id)
		const body = ((m.type === 'conversation') ? m.message.conversation :
		(m.type == 'imageMessage') ? m.message.imageMessage.caption :
		(m.type == 'videoMessage') ? m.message.videoMessage.caption :
		(m.type == 'audioMessage') ? (m.message.audioMessage.caption || '') :
		(m.type == 'extendedTextMessage') ? m.message.extendedTextMessage.text :
		(m.type == 'reactionMessage') ? m.message.reactionMessage.text :
		(m.type == 'buttonsResponseMessage') ? m.message.buttonsResponseMessage.selectedButtonId :
		(m.type == 'listResponseMessage') ? m.message.listResponseMessage.singleSelectReply.selectedRowId :
		(m.type == 'templateButtonReplyMessage') ? m.message.templateButtonReplyMessage.selectedId :
		(m.type == 'interactiveResponseMessage') ? (m.interactive?.id || (m.message?.interactiveResponseMessage?.nativeFlowResponseMessage ? (() => { try { return JSON.parse(m.message.interactiveResponseMessage.nativeFlowResponseMessage.paramsJson).id || '' } catch { return '' } })() : '')) :
		(m.type == 'messageContextInfo') ? (m.message.buttonsResponseMessage?.selectedButtonId || m.message.listResponseMessage?.singleSelectReply?.selectedRowId || '') : (m.body || '')) || m.body || '';

        const validCommandsList = getValidCommands();
        const validCommands = validCommandsList;
        const validCommandsSet = getValidCommandsSet();
		const getQuoted = (m.quoted || m)
		const quoted = (getQuoted.type == 'buttonsMessage') ? getQuoted[Object.keys(getQuoted)[1]] : (getQuoted.type == 'templateMessage') ? getQuoted.hydratedTemplate[Object.keys(getQuoted.hydratedTemplate)[1]] : (getQuoted.type == 'product') ? getQuoted[Object.keys(getQuoted)[0]] : m.quoted ? m.quoted : m
		const senderNumber = (m.sender || '').split(':')[0].replace(/[^0-9]/g, '')
		const botNumberOnly = botNumber.split(':')[0].replace(/[^0-9]/g, '')
		const botLidOnly = sock?.user?.lid ? sock.decodeJid(sock.user.lid).split(':')[0].replace(/[^0-9]/g, '') : ''
		const ownerNumbers = [global.owner, ...(loadOwners(sock) || [])].map(v => String(v).replace(/[^0-9]/g, '')).filter(Boolean)
		const mappedSenderNum = global.lidMap ? global.lidMap[senderNumber] : null

		const isBotSender = m.key.fromMe || m.fromMe || (botNumberOnly && senderNumber === botNumberOnly) || (botLidOnly && senderNumber === botLidOnly) || (mappedSenderNum && (mappedSenderNum === botNumberOnly || mappedSenderNum === botLidOnly));
		const isOwnerSender = isBotSender || ownerNumbers.includes(senderNumber) || m.isDeveloper || (mappedSenderNum && ownerNumbers.includes(mappedSenderNum));
		const isOwner = isOwnerSender ? true : false
		const isCreator = isOwner

        const isButtonReply = [
            'buttonsResponseMessage',
            'listResponseMessage',
            'templateButtonReplyMessage',
            'interactiveResponseMessage'
        ].includes(m.type) || Boolean(m.interactive?.id);
        let effectiveBody = body;
        let effectiveButtonReply = isButtonReply;
        if (!effectiveButtonReply && body) {
            try {
                const resolvedCardCmd = cardReply.resolve(m, body);
                if (resolvedCardCmd) {
                    effectiveBody = resolvedCardCmd;
                    effectiveButtonReply = true;
                }
            } catch {}
        }
        const parsedCmd = prefixMgr.parseCommand(effectiveBody, validCommandsSet, global.db?.settings, isCreator, effectiveButtonReply);
        let isCmd = parsedCmd.isCmd;
        let command = parsedCmd.command;
        let args = parsedCmd.args;
        const usedPrefix = parsedCmd.usedPrefix || prefixMgr.getDisplayPrefix(global.db?.settings);

        // Standardized alias resolution: map any generated alias to the action's canonical
        // command so downstream limit/permission/disabled/cooldown/custom-react checks keep
        // observing the exact same command identity. Legacy original names pass through unchanged.
        if (command) command = pluginLoader.resolveCommandAlias(command);

		const mainOwnersList = (() => {
			try {
				const extra = botCtx.getMainSection('owner');
				return [botCtx.getMainOwner(), ...(Array.isArray(extra) ? extra : [])]
					.map(v => String(v).replace(/[^0-9]/g, ''))
					.filter(Boolean);
			} catch (e) {
				return [String(botCtx.getMainOwner() || '').replace(/[^0-9]/g, '')].filter(Boolean);
			}
		})();
		const isMainOwner = Boolean(isBotSender || mainOwnersList.includes(senderNumber) || (mappedSenderNum && mainOwnersList.includes(mappedSenderNum)));
		const q = args.join(' ')
		const text = q
		const mime = (quoted.msg || quoted).mimetype || ''
		const qmsg = (quoted.msg || quoted)

		const example = (teks) => {
			return `\`📌 ${toBoldSans('CONTOH PENGGUNAAN')}\`\n> ${toMono(`${usedPrefix}${command}`)} ${teks}`;
		}

		const Reply = async (teks, mentions = []) => {
			return sendStyledReply(sock, m.chat, teks, {
				mentions,
				m,
				settings: global.db?.settings
			});
		}

		if (isCmd && command) {
			if (!isCreator) {
				const bannedUsers = botCtx.getRootDb()?.settings?.bannedUsers;
				if (Array.isArray(bannedUsers) && (bannedUsers.includes(m.sender) || (senderNumber && bannedUsers.includes(`${senderNumber}@s.whatsapp.net`)))) {
					return;
				}
			}
			const disabledCmds = botCtx.getRootDb()?.settings?.disabledCommands;
			if (Array.isArray(disabledCmds) && disabledCmds.includes(String(command).toLowerCase())) {
				return Reply(`⛔ *Fitur Dinonaktifkan*\n> ◦ Command *${command}* sedang dinonaktifkan sementara oleh Owner.`);
			}
		}

		if (isCmd) {
			const logTime = moment().tz(global.db?.settings?.timezone || global.timezone || 'Asia/Jakarta').format('HH:mm:ss');
			const roleBadge = isCreator
				? chalk.bgHex('#E63946').white.bold(' OWNER ')
				: chalk.bgHex('#2563EB').white.bold(' USER ');
			const selfBadge = m.fromMe ? chalk.bgHex('#059669').white.bold(' SELF-WA ') : '';
			const locLabel = m.isGroup
				? `${chalk.hex('#38BDF8').bold(m.metadata?.subject || 'Group')} ${chalk.hex('#64748B')(`(${m.chat})`)}`
				: `${chalk.hex('#A78BFA').bold('Private Chat')} ${chalk.hex('#64748B')(`(${m.chat})`)}`;
			const msgPreview = String(body || '').replace(/\s+/g, ' ').trim().slice(0, 90);
			const contactName = m.pushName || 'User';
			const jidDisplay = m.sender || '-';
			const lidDisplay = m.senderLid || (global.phoneToLidMap?.[senderNumber] ? `${global.phoneToLidMap[senderNumber]}@lid` : '-');
			const devDisplay = m.fromMe ? 'paired-wa' : (m.device || 'unknown');
			const borderC = chalk.hex('#475569');
			const lbl = chalk.hex('#94A3B8');

			console.log(
				borderC('╭─ ') + chalk.hex('#FFD166').bold(logTime) + borderC(' ─ ') +
				roleBadge + (selfBadge ? ' ' + selfBadge : '') + ' ' +
				chalk.hex('#06D6A0').bold(`${usedPrefix}${command}`) + '\n' +
				borderC('│ ') + lbl('Kontak  : ') + chalk.white.bold(contactName) + chalk.hex('#64748B')(` (${devDisplay})`) + '\n' +
				borderC('│ ') + lbl('JID     : ') + chalk.hex('#38BDF8')(jidDisplay) + '\n' +
				borderC('│ ') + lbl('LID     : ') + chalk.hex('#C084FC')(lidDisplay) + '\n' +
				borderC('│ ') + lbl('Lokasi  : ') + locLabel + '\n' +
				borderC('│ ') + lbl('Pesan   : ') + chalk.hex('#E2E8F0')(msgPreview || '-') + '\n' +
				borderC('╰──────────────────────────────────────────────────────')
			);
		}

        if (body && typeof body === 'string' && body.trim().length > 0 && !m.isBaileys) {
            const isChessHandled = !isCmd ? await chessPvpCached.handleQuickChessMove(sock, m, body, botCtx.getBotIdentity(sock).botname || global.botname) : false;
            if (isChessHandled) return;
        }

        const formatWithPrefix = (text) => {
            if (!text) return '';
            return text;
        };

        const menureply = async (categoryTeks = '', options = {}) => {
            return menuRenderer.sendStyledMenu({
                sock,
                m,
                botCtx,
                prefixMgr,
                validCommandsList,
                isCreator,
                categoryTeks: categoryTeks ? formatWithPrefix(categoryTeks) : '',
                options
            });
        };

        const sendMenuAudio = async () => {
            try {
                const dbAudioFlag = global.db?.settings?.audiomenu;
                const isAudioActive = (typeof dbAudioFlag === 'boolean')
                    ? dbAudioFlag
                    : ((typeof global.audiomenu !== 'undefined') ? (global.audiomenu === true) : true);
                if (!isAudioActive) {
                    console.log('[AudioMenu] Audio menu dinonaktifkan (audiomenu === false)');
                    return;
                }

                const primaryDir = botCtx.getAudioMenuDir(sock);
                const fallbackDir = path.join(process.cwd(), 'assets', 'media');
                const candidates = ['menu.ogg', 'menu.mp3', 'menu.m4a'];

                let audioPath = '';
                for (const f of candidates) {
                    const p = path.join(primaryDir, f);
                    if (fs.existsSync(p)) { audioPath = p; break; }
                }
                if (!audioPath && primaryDir !== fallbackDir) {
                    for (const f of candidates) {
                        const p = path.join(fallbackDir, f);
                        if (fs.existsSync(p)) { audioPath = p; break; }
                    }
                }

                if (!audioPath) {
                    console.log('[AudioMenu] File audio menu tidak ditemukan di:', primaryDir, fallbackDir);
                    return;
                }

                const stat = fs.statSync(audioPath);
                if (!(global._audioMenuCache instanceof Map)) {
                    global._audioMenuCache = new Map();
                }
                let cached = global._audioMenuCache.get(audioPath);
                if (!cached || cached.mtime !== stat.mtimeMs || !cached.buffer) {
                    const buffer = fs.readFileSync(audioPath);
                    const isOgg = audioPath.endsWith('.ogg');
                    cached = {
                        path: audioPath,
                        mtime: stat.mtimeMs,
                        buffer,
                        isOgg,
                        mimetype: isOgg ? 'audio/ogg; codecs=opus' : audioPath.endsWith('.m4a') ? 'audio/mp4' : 'audio/mpeg'
                    };
                    global._audioMenuCache.set(audioPath, cached);
                }

                await new Promise(r => setTimeout(r, 150));

                const audioPayload = {
                    audio: cached.buffer,
                    mimetype: cached.mimetype,
                    ptt: cached.isOgg
                };

                console.log(`[AudioMenu] Mengirim audio menu (${path.basename(cached.path)}) ke ${m.chat}`);

                let sent = false;
                if (m && m.key && !m.key.fromMe) {
                    try {
                        await sock.sendMessage(m.chat, audioPayload, { quoted: m });
                        sent = true;
                    } catch (quoteErr) {
                        console.log('[AudioMenu] Quoted send failed, retrying unquoted:', quoteErr.message);
                    }
                }
                if (!sent) {
                    await sock.sendMessage(m.chat, audioPayload).catch((e) => {
                        console.log('[AudioMenu] Unquoted send error:', e.message);
                    });
                }
            } catch (err) {
                console.log('[AudioMenu] sendMenuAudio error:', err.message);
            }
        };

        const sendMenuCard = menureply;
        const replyWithImageMenu = menureply;

        const sendSelectList = async ({ title, buttonTitle, captionText, rows, headerImage }) => {
            const identity = botCtx.getBotIdentity(sock);
            const imageUrl = headerImage || identity.image?.menu || global.image?.menu || 'https://image2url.com/r2/default/images/1773625179709-bccac35a-f5a7-4722-88a3-d2fe955d8526.jpg';
            const senderJid = String(m.sender || '').replace(/:\d+@/, '@');
            const senderTag = senderJid.split('@')[0].split(':')[0];
            const botname = identity.botname || global.botname || 'ASTA';
            const fullCaption = captionText || '';
            const hasSenderMention = Boolean(senderTag && fullCaption.includes(`@${senderTag}`));
            const selectMentions = hasSenderMention && senderJid ? [senderJid] : [];

            const sections = [
                {
                    title: toSmallCaps(title || 'Daftar Pilihan'),
                    rows: rows
                }
            ];

            try {
                const { generateWAMessageFromContent, proto, prepareWAMessageMedia } = globalThis.__ASTA_BAILEYS__ || await import('../../core/baileys.js');
                let imageBuffer = null;
                try {
                    const res = await axios.get(imageUrl, {
                        responseType: 'arraybuffer',
                        timeout: 20000,
                        validateStatus: () => true
                    });
                    if (res.status === 200 && res.data && res.data.length) {
                        imageBuffer = Buffer.from(res.data);
                    }
                } catch (e) {
                    console.log('sendSelectList image download error:', e?.message || e);
                }
                let media = imageBuffer
                    ? await prepareWAMessageMedia({ image: imageBuffer }, { upload: sock.waUploadToServer })
                    : await prepareWAMessageMedia({ image: { url: imageUrl } }, { upload: sock.waUploadToServer });
                const headerCfg = media?.imageMessage
                    ? { hasMediaAttachment: true, imageMessage: media.imageMessage }
                    : { hasMediaAttachment: false, title: '' };
                let msg = await generateWAMessageFromContent(m.chat, {
                    interactiveMessage: proto.Message.InteractiveMessage.create({
                        ...(selectMentions.length ? { contextInfo: { mentionedJid: selectMentions } } : {}),
                        body: proto.Message.InteractiveMessage.Body.create({
                            text: fullCaption
                        }),
                        footer: proto.Message.InteractiveMessage.Footer.create({
                            text: `© ${toSmallCaps(botname)}`
                        }),
                        header: proto.Message.InteractiveMessage.Header.create(headerCfg),
                        nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
                            buttons: [
                                {
                                    name: "single_select",
                                    buttonParamsJson: JSON.stringify({
                                        title: buttonTitle || toSmallCaps('Pilih Menu'),
                                        sections: sections
                                    })
                                }
                            ]
                        })
                    })
                }, { quoted: m, userJid: sock.user?.id });
                await sock.relayMessage(m.chat, msg.message, { messageId: msg.key.id });
            } catch (err) {
                console.log('sendSelectList error:', err?.message || err);
                try {
                            let imageBuffer = null;
                    try {
                        const res = await axios.get(imageUrl, {
                            responseType: 'arraybuffer',
                            timeout: 20000,
                            validateStatus: () => true
                        });
                        if (res.status === 200 && res.data && res.data.length) {
                            imageBuffer = Buffer.from(res.data);
                        }
                    } catch (e) {}
                    const fallbackCtx = selectMentions.length ? { contextInfo: { mentionedJid: selectMentions } } : {};
                    if (imageBuffer) {
                        await sock.sendMessage(m.chat, {
                            image: imageBuffer,
                            caption: fullCaption,
                            ...fallbackCtx
                        }, { quoted: m });
                    } else {
                        await sock.sendMessage(m.chat, {
                            image: { url: imageUrl },
                            caption: fullCaption,
                            ...fallbackCtx
                        }, { quoted: m });
                    }
                } catch (err2) {
                    const fallbackCtx = selectMentions.length ? { contextInfo: { mentionedJid: selectMentions } } : {};
                    await sock.sendMessage(m.chat, {
                        text: fullCaption,
                        ...fallbackCtx
                    }, { quoted: m });
                }
            }
        };

        if (!isCmd) {
            global._amVerifState = global._amVerifState || {};
            const amKey = getSenderNumber(m) || m.sender;
            const amSt = global._amVerifState[amKey];
            if (amSt && amSt.step === 'wait_link' && body && typeof body === 'string') {
                const linkMatch = body.trim().match(/https?:\/\/\S+/i);
                if (!linkMatch) return;
                if (amSt.lastMsgId === m.key.id) return;
                amSt.lastMsgId = m.key.id;
                const link = linkMatch[0];
                const email = amSt.email;
                delete global._amVerifState[amKey];

                await Reply(global.mess.wait);
                try {
                    const vRes = await amEngine.verifyAmLink(email, link);
                    const statusIcon = vRes.ok ? '✅ Berhasil' : '❌ Gagal';
                    const detail = vRes.message ? `\n> ◦ Info : *${vRes.message}*` : '';
                    const subInfo = vRes.data?.subscription ? `\n> ◦ Subscription : *${vRes.data.subscription}*` : '';
                    await Reply(`\`⌜ AM Premium Verif ⌟\`\n> ◦ Status : *${statusIcon}*\n> ◦ Email : *${email}*${detail}${subInfo}`);
                } catch (e) {
                    const msg = e.response?.data?.message || e.message;
                    await Reply(`\`⌜ AM Premium Verif ⌟\`\n> ◦ Status : *❌ Gagal*\n> ◦ Email : *${email}*\n> ◦ Info : *${msg}*`);
                }
                return;
            }
        }

        if (!isCmd && isCreator) {
            try {
                const chDraft = chSender.getDraft(sock, m.chat, senderNumber);
                if (chDraft && chDraft.step === 'wait_ch_name' && chDraft.lastMsgId !== m.key.id && body && typeof body === 'string' && body.trim().length > 0 && !m.isBaileys) {
                    const inputName = body.trim();
                    if (['batal', 'cancel'].includes(inputName.toLowerCase())) {
                        chSender.clearDraft(sock, m.chat, senderNumber);
                        return Reply('❌ Pengiriman audio forward ke saluran dibatalkan.');
                    }
                    if (!chDraft.mediaPath || !fs.existsSync(chDraft.mediaPath)) {
                        chSender.clearDraft(sock, m.chat, senderNumber);
                        return Reply('❌ Draft audio sudah kadaluarsa. Silakan ulangi perintah kirimch.');
                    }
                    await sock.sendMessage(m.chat, { react: { text: '⏳', key: m.key } }).catch(() => {});
                    await Reply(`⏳ Mengirim audio forward dengan nama CH *"${inputName}"* ke saluran *${chDraft.chInfo.name}*...\n_⚠️ Pastikan nomor bot sudah jadi Admin di saluran tersebut._`);
                    try {
                        const buf = fs.readFileSync(chDraft.mediaPath);
                        await chSender.sendAudioToChannel(sock, chDraft.chInfo.id, buf, {
                            mode: 'forward',
                            customChName: inputName,
                            asFileMp3: chDraft.asFileMp3,
                            extHint: chDraft.extHint || 'mp3'
                        });
                        chSender.clearDraft(sock, m.chat, senderNumber);
                        await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                        return Reply(
                            `\`✅ AUDIO FORWARD CH TERKIRIM\`\n` +
                            `> ◦ *Saluran Tujuan :* ${chDraft.chInfo.name}\n` +
                            `> ◦ *Nama CH Custom :* ${inputName}\n` +
                            `> ◦ *Format :* ${chDraft.asFileMp3 ? 'Audio MP3' : 'Voice Note (Opus)'}`
                        );
                    } catch (chErr) {
                        chSender.clearDraft(sock, m.chat, senderNumber);
                        await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
                        return Reply(`❌ Gagal mengirim audio ke saluran *${chDraft.chInfo.name}*: ${chErr?.message || chErr}\n\n⚠️ *Pastikan nomor bot sudah menjadi Admin di saluran tersebut!*`);
                    }
                }
            } catch (_) {}

            if (global._jpmDirectTarget?.[m.sender]) {
                const { targetJid, groupSubject } = global._jpmDirectTarget[m.sender];
                delete global._jpmDirectTarget[m.sender];

                const isMedia = /image|video/.test(mime);
                const broadcastText = body.trim();

                await Reply(global.mess.wait);
                try {
                    if (isMedia && qmsg.download) {
                        const buf = await qmsg.download();
                        if (/image/.test(mime)) {
                            await sock.sendMessage(targetJid, { image: buf, caption: broadcastText });
                        } else {
                            await sock.sendMessage(targetJid, { video: buf, caption: broadcastText, mimetype: mime });
                        }
                    } else {
                        await sock.sendMessage(targetJid, { text: broadcastText });
                    }
                    return Reply(`\`⌜ JPM Berhasil ⌟\`\n> ◦ Terkirim ke : *${groupSubject}*\n> ◦ Pesan : *${broadcastText || '[Media]'}*`);
                } catch (e) {
                    return Reply(`❌ Gagal kirim JPM ke ${groupSubject}: ${e.message}`);
                }
            }

            global._jpmState = global._jpmState || {};
            global._outState = global._outState || {};
            const jpmSt = global._jpmState[m.sender];
            const outSt = global._outState[m.sender];

            if (jpmSt && jpmSt.step === 'pilih_nomor' && body && /^[\d\s.,]+$/.test(body.trim())) {
                if (jpmSt.lastMsgId === m.key.id) return;
                const nomorInput = body.trim().replace(/[.,\s]+/g, ',');
                const indices = nomorInput.split(',').map(v => parseInt(v.trim()) - 1)
                    .filter(v => !isNaN(v) && v >= 0 && v < (global._jpmPilihList || []).length);

                if (indices.length === 0) return Reply("❌ Nomor tidak valid. Coba lagi.");

                const selected = indices.map(i => global._jpmPilihList[i]);
                global._jpmState[m.sender] = { step: 'tunggu_pesan', selected, chat: jpmSt.chat, lastMsgId: m.key.id };

                const namaGrup = selected.map((g, i) => `*${i+1}.* ${g.name}`).join('\n');
                return Reply(`\`⌜ Grup Dipilih ⌟\`\n> ◦ Total : *${selected.length} Grup*\n\n${namaGrup}\n\n📝 *Sekarang kirim pesan yang ingin di-broadcast:*`);
            }

            if (jpmSt && jpmSt.step === 'tunggu_pesan') {
                if (jpmSt.lastMsgId === m.key.id) return;
                const targetList = jpmSt.selected || [];
                const isMedia = /image|video/.test(mime);
                const pesanJpm = body.trim();
                let count = 0;
                const delayJpm = global.db?.settings?.delayJpm || 3000;

                delete global._jpmState[m.sender];

                await Reply(`\`⌜ JPM Dimulai ⌟\`\n> ◦ Target : *${targetList.length} Grup*\n> ◦ Delay : *${delayJpm}ms*`);

                for (let g of targetList) {
                    try {
                        if (isMedia && qmsg.download) {
                            const buf = await qmsg.download();
                            if (/image/.test(mime)) {
                                await sock.sendMessage(g.id, { image: buf, caption: pesanJpm });
                            } else {
                                await sock.sendMessage(g.id, { video: buf, caption: pesanJpm, mimetype: mime });
                            }
                        } else {
                            await sock.sendMessage(g.id, { text: pesanJpm });
                        }
                        count++;
                    } catch (e) {
                        console.error(`Gagal jpmpilih ke ${g.id}:`, e.message);
                    }
                    await new Promise(r => setTimeout(r, delayJpm));
                }

                return Reply(`\`⌜ JPM Selesai ⌟\`\n> ◦ Berhasil : *${count} Grup*\n> ◦ Gagal : *${targetList.length - count} Grup*`);
            }

            if (outSt && outSt.step === 'pilih_nomor' && body && /^[\d\s.,]+$/.test(body.trim())) {
                if (outSt.lastMsgId === m.key.id) return;
                const nomorInput = body.trim().replace(/[.,\s]+/g, ',');
                const indices = nomorInput.split(',').map(v => parseInt(v.trim()) - 1)
                    .filter(v => !isNaN(v) && v >= 0 && v < (global._outPilihList || []).length);

                if (indices.length === 0) return Reply("❌ Nomor tidak valid. Coba lagi.");

                outSt.lastMsgId = m.key.id;
                delete global._outState[m.sender];
                const selected = indices.map(i => global._outPilihList[i]);

                let count = 0;
                await Reply(`\`⌜ Keluar Grup ⌟\`\n> ◦ Target : *${selected.length} Grup*\n> ◦ Proses keluar...`);

                for (let g of selected) {
                    try {
                        await sock.groupLeave(g.id);
                        count++;
                    } catch (e) {}
                    await new Promise(r => setTimeout(r, 1500));
                }

                return Reply(`\`⌜ Out Pilih Selesai ⌟\`\n> ◦ Berhasil keluar : *${count} Grup*`);
            }

            if (global._blState?.[m.sender]?.step === 'pilih_nomor' && body && /^[\d\s.,]+$/.test(body.trim())) {
                if (global._blState[m.sender].lastMsgId === m.key.id) return;
                const nomorInput = body.trim().replace(/[.,\s]+/g, ',');
                const indices = nomorInput.split(',').map(v => parseInt(v.trim()) - 1)
                    .filter(v => !isNaN(v) && v >= 0 && v < (global._blPilihList || []).length);

                if (indices.length === 0) return Reply("❌ Nomor tidak valid. Coba lagi.");

                global._blState[m.sender].lastMsgId = m.key.id;
                delete global._blState[m.sender];
                const selected = indices.map(i => global._blPilihList[i]);

                let added = 0, removed = 0;
                for (let g of selected) {
                    if (!global.db.groups[g.id]) global.db.groups[g.id] = {};
                    if (global.db.groups[g.id].blacklistjpm) {
                        global.db.groups[g.id].blacklistjpm = false;
                        removed++;
                    } else {
                        global.db.groups[g.id].blacklistjpm = true;
                        added++;
                    }
                }

                return Reply(`\`⌜ Blacklist JPM ⌟\`\n> ◦ Ditambahkan : *${added} Grup*\n> ◦ Dihapus : *${removed} Grup*`);
            }

            if (global._blState?.[m.sender]?.step === 'delbl' && body && /^[\d\s.,]+$/.test(body.trim())) {
                if (global._blState[m.sender].lastMsgId === m.key.id) return;
                const blList = global._delBlList || [];
                const nomorInput = body.trim().replace(/[.,\s]+/g, ',');
                const indices = nomorInput.split(',').map(v => parseInt(v.trim()) - 1)
                    .filter(v => !isNaN(v) && v >= 0 && v < blList.length);

                if (indices.length === 0) return Reply("❌ Nomor tidak valid. Coba lagi.");

                global._blState[m.sender].lastMsgId = m.key.id;
                delete global._blState[m.sender];
                let count = 0;
                for (let idx of indices) {
                    const [jid] = blList[idx];
                    if (global.db.groups[jid]) {
                        global.db.groups[jid].blacklistjpm = false;
                        count++;
                    }
                }

                return Reply(`\`⌜ Delbl ⌟\`\n> ◦ Dihapus dari blacklist : *${count} Grup*`);
            }
        }

        let quickPickText = null;
        if (!isCmd && !m.isBaileys && body && /^\d{1,2}(\s+(?:single|satuan|pisah))?$/i.test(body.trim())) {
            const stlySession = stlyModCached.getSearchSession(sock, m.chat, m.sender);
            if (stlySession && stlySession.lastMsgId !== m.key.id) {
                const numPick = parseInt(body.trim().split(/\s+/)[0], 10);
                if (numPick >= 1 && numPick <= (stlySession.items || []).length) {
                    isCmd = true;
                    command = 'stikerlydl';
                    args = body.trim().split(/\s+/);
                    quickPickText = body.trim();
                }
            }
        }

        if (!isCmd && !m.isBaileys && body) {
            const handledInteraction = await interaction.tryHandleReply(sock, m, { Reply }).catch(() => false);
            if (handledInteraction) return;
        }

        if (isCmd && command) {
            const cmdLower = String(command).toLowerCase();
            const hasCustomReact = (() => { try { return customReactSvc.hasCustomReactFor(sock, cmdLower); } catch (_) { return false; } })();

            // Fire-and-forget Custom Auto-React (stiker associationType 11 / emoji / multi-react 1-5x)
            if (hasCustomReact) { try { customReactSvc.triggerCustomReact(sock, m, cmdLower); } catch (_) {} }

            const ctx = buildPluginContext({
                sock, m, chatUpdate, store, command, args,
                text: quickPickText !== null ? quickPickText : text,
                q: quickPickText !== null ? quickPickText : q,
                body, quoted, mime, qmsg, botNumber, senderNumber, botNumberOnly, botLidOnly,
                isCreator, isOwner, isMainOwner, isCmd, hasCustomReact,
                Reply, example, menureply, sendMenuAudio, sendMenuCard,
                replyWithImageMenu, sendSelectList,
                getTargetNumber, getSenderNumber, resolveTargetNumber,
                loadOwners, uploadToCDN, loadBadwords, saveBadwords,
                validCommands, validCommandsList,
                database, usedPrefix, formatWithPrefix
            });
            await runCommandPipeline({
                pluginLoader,
                command,
                ctx
            });


        }
    } catch (err) {
        console.error(err);
        if (sock && m?.chat) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            await sock.sendMessage(m.chat, { text: `❌ *Terjadi error pada handler command:*
> ◦ ${err?.message || String(err)}` }, { quoted: m }).catch(() => {});
        }
    }
    });
};

Object.defineProperty(handler, "validCommands", {
    get: () => pluginLoader.getValidCommands(),
    enumerable: true
});

export default handler;
