const DEFAULT_MESSAGES = Object.freeze({
    success: ({ title = 'BERHASIL', detail = '', hint = '' } = {}) => [
        `ASTA / ${String(title).toUpperCase()}`,
        detail,
        hint ? `\nSaran: ${hint}` : ''
    ].filter(Boolean).join('\n'),
    error: ({ title = 'BELUM BERHASIL', detail = 'Permintaan belum dapat diproses.', cause = '', hint = '' } = {}) => [
        `ASTA / ${String(title).toUpperCase()}`,
        detail,
        cause ? `Penyebab: ${cause}` : '',
        hint ? `Solusi: ${hint}` : ''
    ].filter(Boolean).join('\n'),
    info: ({ title = 'INFORMASI', detail = '', rows = [], footer = '' } = {}) => [
        `ASTA / ${String(title).toUpperCase()}`,
        detail,
        ...rows.map((row) => `${row.label}: ${row.value}`),
        footer
    ].filter(Boolean).join('\n'),
    permission: ({ action = 'menggunakan fitur ini', requirement = 'hubungi administrator bot' } = {}) =>
        `ASTA / AKSES TERBATAS\nKamu belum memiliki izin untuk ${action}.\nPersyaratan: ${requirement}.`,
    loading: ({ action = 'Permintaan' } = {}) => `ASTA / PROCESSING\n${action} sedang diproses. Mohon tunggu.`,
    help: ({ command = '', usage = '', description = '', example = '' } = {}) => [
        `ASTA / PANDUAN COMMAND`,
        command ? `Command: ${command}` : '',
        description,
        usage ? `Format: ${usage}` : '',
        example ? `Contoh: ${example}` : ''
    ].filter(Boolean).join('\n')
});

function renderMessage(type, data = {}) {
    const renderer = DEFAULT_MESSAGES[String(type || '').toLowerCase()];
    if (!renderer) throw new TypeError(`Tipe pesan tidak dikenal: ${type}`);
    return renderer(data);
}

export { DEFAULT_MESSAGES, renderMessage };

export default {
    DEFAULT_MESSAGES,
    renderMessage
};
