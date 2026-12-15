/**
 * Identitas publik ASTA.
 *
 * File ini adalah pusat konfigurasi identitas bot secara manual (Single Source of Truth).
 * Anda bebas mengubah nilai default di bawah ini sebelum menjalankan bot.
 * Perubahan via command (`setbotname`, `setnamaowner`, `setchannel`, dll.) juga akan
 * tersimpan persisten ke database (`db.settings.identityOverrides`) serta `settings.js`.
 *
 * Jangan menaruh token, API key, password, kredensial panel, atau data autentikasi di sini.
 * Pengaturan koneksi WhatsApp tetap berada pada jalur konfigurasi orisinal.
 */
const DEFAULT_IDENTITY = {
    project: {
        name: 'ASTA',
        tagline: '5-Leaf Grimoire • Anti-Magic System',
        source: 'Komunikasi',
        license: 'MIT',
        repo: 'Pratama-Host/asta',
        version: '2.1.1'
    },
    bot: {
        name: 'Asta',
        theme: 'Black Clover — Anti-Magic',
        packname: 'Asta',
        author: 'Alfredo Philia',
        asciiName: 'ASTA',
        asciiFont: 'ANSI Shadow',
        number: '6287899151000',
        bio: ''
    },
    owner: {
        name: 'Alfredo Philia',
        number: '6287899151000',
        email: 'admin@asta.tech'
    },
    channel: {
        name: 'Asta',
        url: 'https://whatsapp.com/channel/0029Vb5fse6Fi8xUSdIjI53X',
        id: '120363404671217497@newsletter'
    },
    payment: {
        qris: 'https://db.lamora.my.id/uploads/logo_file-1790541121093.jpg',
        dana: '62888888',
        gopay: '62888888',
        an: 'Asta'
    },
    media: {
        menu: '',
        qris: 'https://db.lamora.my.id/uploads/logo_file-1790541121093.jpg',
        audiomenu: true,
        menuStyle: 1
    },
    messaging: {
        header: ''
    }
};

export function createDefaultIdentity() {
    return structuredClone(DEFAULT_IDENTITY);
}

export function resolveMessageHeader(botName = DEFAULT_IDENTITY.bot.name, customHeader = DEFAULT_IDENTITY.messaging.header) {
    const cleanCustom = String(customHeader || '').trim();
    if (cleanCustom) return cleanCustom;
    const cleanBot = String(botName || DEFAULT_IDENTITY.bot.name || 'ASTA').trim();
    return cleanBot.toUpperCase();
}

export function buildDefaultMessages(botName = DEFAULT_IDENTITY.bot.name, customHeader = DEFAULT_IDENTITY.messaging.header) {
    const hdr = resolveMessageHeader(botName, customHeader);
    return {
        owner: `${hdr} / SEGEL OWNER\nPerintah ini hanya bisa diaktifkan oleh pemegang Grimoire utama (owner bot).`,
        admin: `${hdr} / OTORITAS GRUP\nPerintah ini khusus untuk admin grup.`,
        botAdmin: `${hdr} / BUTUH IZIN ADMIN\nJadikan bot sebagai admin grup terlebih dahulu, lalu ulangi perintah.`,
        group: `${hdr} / KHUSUS GRUP\nPerintah ini hanya dapat dijalankan di dalam grup WhatsApp.`,
        wait: `${hdr} / ANTI-MAGIC PROSES\nPermintaan diterima. Grimoire sedang memproses perintahmu...`,
        error: `${hdr} / GANGGUAN MANA\nProses belum berhasil diselesaikan. Periksa detail pesan atau coba kembali.`,
        done: `${hdr} / EKSEKUSI SELESAI\nPerintah berhasil dijalankan tanpa hambatan.`,
        prem: `${hdr} / AKSES BLACK BULLS\nFitur ini memerlukan akses premium.`,
        limit: `${hdr} / MANA HABIS\nLimit harian telah tercapai. Ketik \`claim\` untuk memulihkan limit yang tersedia.`
    };
}

function deepFreeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
    return value;
}

const frozenIdentity = deepFreeze(createDefaultIdentity());

export { DEFAULT_IDENTITY };
export default frozenIdentity;
