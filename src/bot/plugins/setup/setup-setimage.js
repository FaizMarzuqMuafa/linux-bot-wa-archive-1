import {
    formatCard,
    requireMainSetupAccess,
    updateSettingsImage,
    updateSettingsPayment,
    uploadImageToCdn,
    saveMainLocalMenuImage,
    saveMainLocalMenuVideo
} from './_helper.js';

export default {
    name: 'setimage',
    category: 'setup',
    commands: ['setimage', 'aturgambar', 'stmg'],

    async execute(ctx) {
        if (!requireMainSetupAccess(ctx)) return true;
        const { sock, m, args, Reply, axios, uploadToCDN, usedPrefix } = ctx;

        const targetKey = (args[0] || '').toLowerCase().trim();
        const urlArg = args.slice(1).join(' ').trim();
        const qMsg = m.quoted ? m.quoted : m;
        const mimeType = (qMsg.msg || qMsg).mimetype || '';
        const isImg = /image/.test(mimeType);
        const isVideo = /video|gif/.test(mimeType);

        if (!['menu', 'qris', 'thumb', 'thumbnail', 'video', 'gif'].includes(targetKey)) {
            const curImg = global._mainConfig?.image || global.image || {};
            return Reply(formatCard({
                icon: '🖼️',
                title: 'PENGATURAN GLOBAL MEDIA BOT UTAMA',
                rows: [
                    { label: 'image.menu', value: curImg.menu || '-' },
                    { label: 'image.qris', value: curImg.qris || '-' },
                    { label: 'image.menuVideo', value: curImg.menuVideo || 'assets/media/menu.mp4' }
                ],
                body:
                    `📌 *Cara Penggunaan:*\n` +
                    `> ◦ \`${usedPrefix}setimage menu <url>\` (atau reply foto)\n` +
                    `> ◦ \`${usedPrefix}setimage qris <url>\` (atau reply foto)\n` +
                    `> ◦ \`${usedPrefix}setimage video <url>\` (atau reply video/mp4 untuk GIF menu)`
            }));
        }

        if (targetKey === 'video' || targetKey === 'gif') {
            let videoBuf = null;
            let sourceLabel = '';
            if (isVideo) {
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                Reply(global.mess.wait);
                try {
                    videoBuf = await qMsg.download();
                    if (!videoBuf) return Reply('❌ Gagal mengunduh video/GIF.');
                    sourceLabel = 'Reply Media (MP4 Lokal)';
                } catch (e) {
                    return Reply(`❌ Gagal memproses video: ${e.message}`);
                }
            } else if (/^https?:\/\//i.test(urlArg)) {
                sourceLabel = urlArg;
            } else {
                return Reply(`📌 Kirim/reply video MP4 dengan caption \`${usedPrefix}setimage video\` atau ketik \`${usedPrefix}setimage video https://url-video.mp4\``);
            }

            const ext = targetKey === 'gif' && /gif/i.test(mimeType || urlArg) ? 'gif' : 'mp4';
            const savedPath = await saveMainLocalMenuVideo(videoBuf || urlArg, axios, ext);
            if (!savedPath) {
                return Reply('❌ Gagal menyimpan video menu ke assets/media/.');
            }
            updateSettingsImage({ menuVideo: `assets/media/menu.${ext}` });
            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
            return Reply(formatCard({
                icon: '🎬',
                title: 'VIDEO / GIF MENU BOT UTAMA DIUBAH',
                rows: [
                    { label: 'Sumber', value: sourceLabel },
                    { label: 'File Lokal', value: `assets/media/menu.${ext}` },
                    { label: 'Penyimpanan', value: 'Lokal + settings.js (Bot Utama)' }
                ]
            }));
        }

        const normalizedKey = (targetKey === 'thumb' || targetKey === 'thumbnail') ? 'menu' : targetKey;
        let finalUrl = '';
        let imgBuffer = null;

        if (isImg) {
            await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
            Reply(global.mess.wait);
            try {
                imgBuffer = await qMsg.download();
                if (!imgBuffer) return Reply('❌ Gagal mengunduh gambar.');
                finalUrl = await uploadImageToCdn(imgBuffer, mimeType, uploadToCDN);
                if (!finalUrl) return Reply('❌ Gagal mengunggah gambar ke CDN.');
            } catch (e) {
                return Reply(`❌ Gagal memproses gambar: ${e.message}`);
            }
        } else if (/^https?:\/\//i.test(urlArg)) {
            finalUrl = urlArg;
        } else {
            return Reply(`📌 Kirim/reply foto dengan caption \`${usedPrefix}setimage ${normalizedKey}\` atau ketik \`${usedPrefix}setimage ${normalizedKey} https://url-gambar.jpg\``);
        }

        updateSettingsImage({ [normalizedKey]: finalUrl });
        if (normalizedKey === 'menu') {
            await saveMainLocalMenuImage(imgBuffer || finalUrl, axios);
        } else if (normalizedKey === 'qris') {
            updateSettingsPayment({ qris: finalUrl });
        }

        await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        return Reply(formatCard({
            icon: '🖼️',
            title: `GLOBAL IMAGE (${normalizedKey.toUpperCase()}) DIUBAH`,
            rows: [
                { label: 'Key', value: `global.image.${normalizedKey}` },
                { label: 'URL Baru', value: finalUrl },
                { label: 'Penyimpanan', value: 'Permanen di settings.js (Bot Utama)' }
            ]
        }));
    }
};
