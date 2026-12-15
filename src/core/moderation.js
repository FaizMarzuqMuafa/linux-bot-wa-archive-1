import * as botCtx from './context.js';
import { getAfk, removeAfk, formatDuration as formatAfkDuration } from '../services/afk.js';

async function runGroupModeration(sock, m, isOwnerOrBot) {
    if (m.isGroup && global.db?.groups?.[m.chat]?.mute === true) {
        if (!isOwnerOrBot) return;
    }

    if (m.isGroup && global.db?.groups?.[m.chat] && !m.isAdmin && sock.user && m.sender !== sock.decodeJid(sock.user.id) && !m.key.fromMe) {
        const groupData = global.db.groups[m.chat];
        const isBotAdmin = m.isBotAdmin;

        if (isBotAdmin) {

            if (groupData.antibadword === true && m.body) {
                const rawBadwords = botCtx.getSection('badwords', sock);
                const badwords = (rawBadwords && Array.isArray(rawBadwords.words)) ? rawBadwords : { words: [] };
                const words = m.body.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/\s+/);
                let isToxic = false;
                for (const word of words) {
                    const cleanWord = word.replace(/[^a-z0-9]/gi, '');
                    if (badwords.words.includes(cleanWord)) {
                        isToxic = true;
                        break;
                    }
                }

                    if (isToxic) {
                        await sock.sendMessage(m.chat, { delete: m.key });
                        await sock.sendMessage(m.chat, {
                            text: `\`⌜ Kata Kasar Terdeteksi ⌟\`\n> ◦ *User :* @${m.sender.split("@")[0]}\n> ◦ *Pelanggaran :* Menggunakan kata kasar terlarang\n> ◦ *Tindakan :* Pesan otomatis dihapus`,
                            mentions: [m.sender]
                        });
                        return true;
                    }
                }

                const isSwgc = m.type === 'groupStatusMentionMessage' ||
                               Boolean(m.message?.groupStatusMentionMessage) ||
                               Boolean(m.message?.broadcastMessage) ||
                               m.msg?.contextInfo?.remoteJid === 'status@broadcast' ||
                               m.quoted?.chat === 'status@broadcast' ||
                               m.msg?.contextInfo?.participant === 'status@broadcast';

                if (isSwgc) {
                    if (groupData.antiswgc_kick === true || groupData.antiswgc === 'kick') {
                        await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
                        await sock.sendMessage(m.chat, {
                            text: `\`⌜ Anti SWGC (Kick) ⌟\`\n> ◦ *User :* @${m.sender.split("@")[0]}\n> ◦ *Pelanggaran :* Membagikan Story/Status WA ke Grup\n> ◦ *Tindakan :* Pesan dihapus & Dikeluarkan dari grup`,
                            mentions: [m.sender]
                        }).catch(() => {});
                        await sock.groupParticipantsUpdate(m.chat, [m.sender], 'remove').catch(() => {});
                        return true;
                    } else if (groupData.antiswgc === true || groupData.antiswgc === 'delete') {
                        await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
                        await sock.sendMessage(m.chat, {
                            text: `\`⌜ Anti SWGC (Delete) ⌟\`\n> ◦ *User :* @${m.sender.split("@")[0]}\n> ◦ *Pelanggaran :* Membagikan Story/Status WA ke Grup\n> ◦ *Tindakan :* Pesan otomatis dihapus`,
                            mentions: [m.sender]
                        }).catch(() => {});
                        return true;
                    }
                }

                const isTagSw = m.type === 'groupStatusMentionMessage' ||
                                Boolean(m.message?.groupStatusMentionMessage) ||
                                (m.msg?.contextInfo?.remoteJid === 'status@broadcast' && (m.mentionedJid?.length > 0 || m.msg?.contextInfo?.mentionedJid?.length > 0));

                if (isTagSw) {
                    if (groupData.antitagswkick === true || groupData.antitagsw === 'kick') {
                        await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
                        await sock.sendMessage(m.chat, {
                            text: `\`⌜ Anti Tag SW (Kick) ⌟\`\n> ◦ *User :* @${m.sender.split("@")[0]}\n> ◦ *Pelanggaran :* Tag / Mention Status WA ke Grup\n> ◦ *Tindakan :* Pesan dihapus & Dikeluarkan dari grup`,
                            mentions: [m.sender]
                        }).catch(() => {});
                        await sock.groupParticipantsUpdate(m.chat, [m.sender], 'remove').catch(() => {});
                        return true;
                    } else if (groupData.antitagsw === true || groupData.antitagsw === 'delete') {
                        await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
                        await sock.sendMessage(m.chat, {
                            text: `\`⌜ Anti Tag SW (Delete) ⌟\`\n> ◦ *User :* @${m.sender.split("@")[0]}\n> ◦ *Pelanggaran :* Tag / Mention Status WA ke Grup\n> ◦ *Tindakan :* Pesan otomatis dihapus`,
                            mentions: [m.sender]
                        }).catch(() => {});
                        return true;
                    }
                }

            if (groupData.antihidetag === true && m.mentionedJid && m.mentionedJid.length > 10) {
                await sock.sendMessage(m.chat, { delete: m.key });
                await sock.sendMessage(m.chat, {
                    text: `\`⌜ Anti Hidetag ⌟\`\n> ◦ *User :* @${m.sender.split("@")[0]}\n> ◦ *Pelanggaran :* Hidetag / Tag massal terdeteksi\n> ◦ *Tindakan :* Pesan otomatis dihapus`,
                    mentions: [m.sender]
                });
                return true;
            }

            const regexLink = /(https?:\/\/)?(chat\.whatsapp\.com|wa\.me|whatsapp\.com(\/channel)?|buka\s?tautan\s?ini\s?untuk\s?bergabung\s?ke\s?grup\s?whatsapp)/gi;
            const regexWaLink = /wa\.me|api\.whatsapp\.com\/send|wa\.link/i;
            const regexAllLinks = /(https?:\/\/[^\s]+)/gi;

            const isThisGroupLink = async (text, chatId) => {
                try {
                    const gclink = `https://chat.whatsapp.com/${await sock.groupInviteCode(chatId)}`;
                    const isLinkThisGc = new RegExp(gclink, 'i');
                    return isLinkThisGc.test(text);
                } catch {
                    return false;
                }
            };

            if (m.body) {
                const hasLink = regexLink.test(m.body);
                const hasWaLink = regexWaLink.test(m.body);
                const hasAllLink = regexAllLinks.test(m.body);

                if (groupData.antilink === true && hasLink) {
                    if (!(await isThisGroupLink(m.body, m.chat))) {
                        await sock.sendMessage(m.chat, {
                            text: `🚫 *ANTI LINK AKTIF* 🚫\n@${m.sender.split("@")[0]} link grup lain terdeteksi!\n\nKamu akan dikeluarkan karena admin sudah mengaktifkan fitur antilink.`,
                            mentions: [m.sender]
                        });
                        await sock.sendMessage(m.chat, { delete: m.key });
                        await new Promise(resolve => setTimeout(resolve, 1000));
                        await sock.groupParticipantsUpdate(m.chat, [m.sender], "remove");
                        return true;
                    }
                }

                if (groupData.antilink2 === true && hasLink) {
                    if (!(await isThisGroupLink(m.body, m.chat))) {
                        await sock.sendMessage(m.chat, {
                            text: `⚠️ *PERINGATAN LINK TERDETEKSI* ⚠️\n@${m.sender.split("@")[0]} pesan kamu otomatis dihapus karena antilink aktif di grup ini.`,
                            mentions: [m.sender]
                        });
                        await sock.sendMessage(m.chat, { delete: m.key });
                        return true;
                    }
                }

                if (groupData.antilinkWa === true && hasWaLink) {
                    await sock.sendMessage(m.chat, {
                        text: `⚠️ *PERINGATAN LINK WA* ⚠️\n@${m.sender.split("@")[0]} pesan kamu otomatis dihapus karena antilink wa aktif di grup ini.`,
                        mentions: [m.sender]
                    });
                    await sock.sendMessage(m.chat, { delete: m.key });
                    return true;
                }

                if (groupData.antilinkAll === true && hasAllLink) {
                    if (!(await isThisGroupLink(m.body, m.chat))) {
                        await sock.sendMessage(m.chat, {
                            text: `⚠️ *PERINGATAN LINK* ⚠️\n@${m.sender.split("@")[0]} pesan kamu otomatis dihapus karena antilink all aktif di grup ini.`,
                            mentions: [m.sender]
                        });
                        await sock.sendMessage(m.chat, { delete: m.key });
                        return true;
                    }
                }

                if (groupData.antijudol === true) {
                    const judolPattern = /\b(slot\s*gacor|maxwin|zeus\s*x?\d+|scatter\s*hitam|depo\s*\d+k|wd\s*cepat|jp\s*paus|situs\s*slot|togel\s*online|bola\s*parlay|agen\s*slot|rtp\s*live|mahjong\s*ways)\b/i;
                    if (judolPattern.test(m.body)) {
                        await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
                        await sock.sendMessage(m.chat, {
                            text: `\`⌜ Anti Judol ⌟\`\n> ◦ *User :* @${m.sender.split("@")[0]}\n> ◦ *Pelanggaran :* Promosi / konten judi online terdeteksi\n> ◦ *Tindakan :* Pesan otomatis dihapus`,
                            mentions: [m.sender]
                        }).catch(() => {});
                        return true;
                    }
                }

                if (groupData.antiphising === true) {
                    const phishPattern = /(dana[\-_.]?kaget[^\s]*\.(xyz|top|club|site|online|vip|icu|buzz|click)|claim[\-_.]?(hadiah|saldo|gratis)|login[\-_.]?wa[\-_.]?web|bit\.ly\/[a-z0-9]*(claim|hadiah|dana|free))/i;
                    if (phishPattern.test(m.body)) {
                        await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
                        await sock.sendMessage(m.chat, {
                            text: `\`⌜ Anti Phising ⌟\`\n> ◦ *User :* @${m.sender.split("@")[0]}\n> ◦ *Pelanggaran :* Tautan mencurigakan / indikasi phising\n> ◦ *Tindakan :* Pesan otomatis dihapus`,
                            mentions: [m.sender]
                        }).catch(() => {});
                        return true;
                    }
                }

                if (groupData.antivirtex === true) {
                    const invisibleCount = (m.body.match(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g) || []).length;
                    if (m.body.length > 4000 || invisibleCount > 80) {
                        await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
                        await sock.sendMessage(m.chat, {
                            text: `\`⌜ Anti Virtex ⌟\`\n> ◦ *User :* @${m.sender.split("@")[0]}\n> ◦ *Pelanggaran :* Pesan terlalu panjang / karakter virtex terdeteksi\n> ◦ *Tindakan :* Pesan otomatis dihapus`,
                            mentions: [m.sender]
                        }).catch(() => {});
                        return true;
                    }
                }
            }

            if (groupData.antisticker === true && m.type === 'stickerMessage') {
                await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
                return true;
            }

            if (groupData.antidocument === true && (m.type === 'documentMessage' || m.type === 'documentWithCaptionMessage')) {
                await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
                return true;
            }

            if (groupData.mutedMembers && groupData.mutedMembers[m.sender]) {
                const muteUntil = groupData.mutedMembers[m.sender];
                if (muteUntil === true || (typeof muteUntil === 'number' && muteUntil > Date.now())) {
                    await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
                    return true;
                } else {
                    delete groupData.mutedMembers[m.sender];
                }
            }

            if (Number(groupData.slowmode) > 0) {
                global._slowmodeMap = global._slowmodeMap || {};
                const smKey = `${m.chat}_${m.sender}`;
                const lastTs = global._slowmodeMap[smKey] || 0;
                const waitMs = Number(groupData.slowmode) * 1000;
                if (Date.now() - lastTs < waitMs) {
                    await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
                    return true;
                }
                global._slowmodeMap[smKey] = Date.now();
            }

            if (groupData.antispam === true) {
                global._spamWindow = global._spamWindow || {};
                const spKey = `${m.chat}_${m.sender}`;
                const nowTs = Date.now();
                const list = (global._spamWindow[spKey] || []).filter(t => nowTs - t < 5000);
                list.push(nowTs);
                global._spamWindow[spKey] = list;
                if (list.length >= 6) {
                    await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
                    if (list.length === 6) {
                        await sock.sendMessage(m.chat, {
                            text: `\`⌜ Anti Spam ⌟\`\n> ◦ *User :* @${m.sender.split("@")[0]}\n> ◦ *Pelanggaran :* Mengirim pesan terlalu cepat (spam)\n> ◦ *Tindakan :* Pesan otomatis dihapus`,
                            mentions: [m.sender]
                        }).catch(() => {});
                    }
                    return true;
                }
            }
        }
    }

    if (m.isGroup && !m.key.fromMe && m.sender && !m.isBaileys) {
        try {
            if (!global.db.groups[m.chat]) global.db.groups[m.chat] = {};
            const g = global.db.groups[m.chat];
            if (!g.chatStats || typeof g.chatStats !== 'object') g.chatStats = {};
            if (!g.chatStats[m.sender]) {
                g.chatStats[m.sender] = { count: 0, lastChat: 0, name: m.pushName || '' };
            }
            g.chatStats[m.sender].count = (g.chatStats[m.sender].count || 0) + 1;
            g.chatStats[m.sender].lastChat = Date.now();
            if (m.pushName && m.pushName !== 'User') g.chatStats[m.sender].name = m.pushName;
        } catch (_) {}
    }

    if (!m.key.fromMe && m.sender && !m.isBaileys && m.pushName && m.pushName !== 'User') {
        try {
            if (global.db && global.db.users) {
                if (!global.db.users[m.sender]) global.db.users[m.sender] = {};
                global.db.users[m.sender].name = m.pushName;
                global.db.users[m.sender].lastSeen = Date.now();
            }
        } catch (_) {}
    }

    if (m.isGroup && !m.key.fromMe) {

        const afkSender = getAfk(m.sender);
        const isAfkCmd = typeof m.body === 'string' && m.body.trim().toLowerCase().startsWith('afk');

        if (afkSender && !isAfkCmd) {
            const prevAfk = removeAfk(m.sender);
            if (prevAfk) {
                const durationStr = formatAfkDuration(Date.now() - prevAfk.time);
                await sock.sendMessage(m.chat, {
                    text: `\`⌜ Berhenti AFK 👋 ⌟\`\n> ◦ *User :* @${m.sender.split('@')[0]}\n> ◦ *Alasan Sebelumnya :* ${prevAfk.reason}\n> ◦ *Durasi AFK :* ${durationStr}\n> ◦ *Status :* Kembali Online`,
                    mentions: [m.sender]
                }, { quoted: m }).catch(() => {});
            }
        }

        const mentionedJids = [...(m.mentionedJid || [])];
        if (m.quoted?.sender && !mentionedJids.includes(m.quoted.sender)) {
            mentionedJids.push(m.quoted.sender);
        }

        for (const jid of mentionedJids) {
            if (jid === m.sender) continue;
            const targetAfk = getAfk(jid);
            if (targetAfk) {
                const durationStr = formatAfkDuration(Date.now() - targetAfk.time);
                await sock.sendMessage(m.chat, {
                    text: `\`⌜ Pengguna Sedang AFK 💤 ⌟\`\n> ◦ *User :* @${jid.split('@')[0]}\n> ◦ *Alasan :* ${targetAfk.reason}\n> ◦ *Sejak :* ${durationStr} yang lalu\n\n> ◦ *Catatan :* Jangan tag dia sampai kembali aktif!`,
                    mentions: [jid]
                }, { quoted: m }).catch(() => {});
                break;
            }
        }
    }


    return false;
}

export { runGroupModeration };
export default { runGroupModeration };
