// Balasan dengan tombol salin. ID tetap ada di teks, jadi aman jika tombol tidak tampil.
export async function replyWithCopy({ sock, m, Reply }, text, copies, mentions = []) {
    const interactiveButtons = copies
        .filter((c) => c.value && c.value !== '-')
        .map((c) => ({
            name: 'cta_copy',
            buttonParamsJson: JSON.stringify({ display_text: c.label || '📋 Salin ID', copy_code: c.value })
        }));
    if (!interactiveButtons.length) return Reply(text, mentions);
    try {
        return await sock.sendMessage(
            m.chat,
            { text, interactiveButtons, ...(mentions.length ? { mentions } : {}) },
            { quoted: m }
        );
    } catch (_) {
        return Reply(text, mentions);
    }
}
