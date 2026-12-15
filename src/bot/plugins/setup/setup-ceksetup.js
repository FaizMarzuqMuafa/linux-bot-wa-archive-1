import { formatCard, toMono, requireMainSetupAccess } from './_helper.js';
import menuRenderer from '../../../services/menu-renderer.js';
import replyStyler from '../../../services/reply-styler.js';

export default {
    name: 'ceksetup',
    category: 'setup',
    commands: ['ceksetup', 'setupcek', 'ckstp'],

    async execute(ctx) {
        if (!requireMainSetupAccess(ctx)) return true;
        const { Reply, botCtx, fs, path, usedPrefix } = ctx;
        const cfg = botCtx.getMainConfig();
        const mediaDir = path.join(process.cwd(), 'assets', 'media');
        const hasAudioFile = ['menu.ogg', 'menu.mp3', 'menu.m4a'].some((f) => fs.existsSync(path.join(mediaDir, f)));
        const hasVideoFile = ['menu.mp4', 'menu.gif'].some((f) => fs.existsSync(path.join(mediaDir, f)));
        const activeStyle = menuRenderer.getStyleInfo(menuRenderer.getMenuStyle(global.db?.settings));
        const activeReplyStyle = replyStyler.getReplyStyleInfo(replyStyler.getReplyStyle(global.db?.settings));
        const audioOn = (typeof global.db?.settings?.audiomenu === 'boolean')
            ? global.db.settings.audiomenu
            : (cfg.audiomenu !== false);
        const headerDisplay = cfg.messHeader || `${String(cfg.botname || 'ASTA').toUpperCase()} (auto)`;

        return Reply(formatCard({
            icon: '⚙️',
            title: 'KONFIGURASI BOT UTAMA',
            rows: [
                { label: 'Nama Bot', value: cfg.botname || '-' },
                { label: 'No Owner', value: toMono(cfg.owner || '-') },
                { label: 'Nama Owner', value: cfg.namaOwner || '-' },
                { label: 'Email Owner', value: toMono(cfg.email || global.cpanelEmail?.defaultEmail || '-') },
                { label: 'Packname', value: cfg.packname || '-' },
                { label: 'Author Stiker', value: cfg.author || cfg.namaOwner || '-' },
                { label: 'ASCII Name', value: `${cfg.asciiName || cfg.botname || '-'} (${cfg.asciiFont || 'ANSI Shadow'})` },
                { label: 'Header Pesan', value: headerDisplay },
                { label: 'Channel Nama', value: cfg.channel?.name || '-' },
                { label: 'Channel URL', value: cfg.channel?.url || '-' },
                { label: 'Channel ID', value: toMono(cfg.channel?.id || '-') },
                { label: 'Audio Menu', value: `${audioOn ? '🟢 Aktif (ON)' : '🔴 Nonaktif (OFF)'} • File: ${hasAudioFile ? 'Ada' : 'Kosong'}` },
                { label: 'Menu Style', value: `${activeStyle.id}. ${activeStyle.name} (${activeStyle.key})` },
                { label: 'Reply Style', value: `${activeReplyStyle.id}. ${activeReplyStyle.name} (${activeReplyStyle.key})` },
                { label: 'Menu Video/GIF', value: hasVideoFile ? 'Ada (Lokal)' : (cfg.image?.menuVideo || 'Kosong (Fallback Gambar)') },
                { label: 'Thumb / Menu Img', value: cfg.image?.menu || '-' },
                { label: 'QRIS Img', value: cfg.image?.qris || cfg.payment?.qris || '-' },
                { label: 'Dana', value: toMono(cfg.payment?.dana || '-') },
                { label: 'GoPay', value: toMono(cfg.payment?.gopay || '-') },
                { label: 'Atas Nama', value: cfg.payment?.an || '-' }
            ],
            footer: `Ketik ${usedPrefix}menu setup untuk melihat daftar perintah ubah identitas & config bot`
        }));
    }
};
