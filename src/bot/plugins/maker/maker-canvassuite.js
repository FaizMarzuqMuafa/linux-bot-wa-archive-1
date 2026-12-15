import axios from 'axios';
import FormData from 'form-data';
import moment from 'moment-timezone';
import {
    extractRawArgs,
    getInputImageBuffer,
    getAvatarBuffer,
    assertImageBuffer,
    uploadTempImage
} from '../../../services/maker-helpers.js';
import { renderIqcPink } from '../../../services/maker-suite/iqc-pink.js';
import { renderIQCMerah } from '../../../services/maker-suite/iqc-merah.js';
import { renderIqcWindows } from '../../../services/maker-suite/iqc-windows.js';
import {
    QUOTES_BACKGROUNDS,
    renderBuatQuotes,
    renderCommentQuote,
    renderKwitansiPdf,
    parseMoney,
    terbilang,
    rp,
    cap
} from '../../../services/maker-suite/quotes-and-docs.js';
import {
    renderEktp,
    renderFakeDana,
    renderFakeBankJago,
    renderFakeAtm,
    renderFakeSertifikat,
    renderFakeStory,
    renderNokia,
    renderFakeTweetLocal
} from '../../../services/maker-suite/cards-and-memes.js';

const AWARDS = [
    'Best Darling of The Year', 'Most Lovable Person', 'Outstanding Achievement',
    'Best Wife/Husband Ever', 'Most Handsome/Beautiful', 'Kindest Heart Award',
    'Best Smile Award', 'Most Loyal Friend', 'Cutest Couple Award'
];

export default {
    name: 'asta-canvas-suite',
    category: 'maker',
    commands: [
        'ektp', 'buatektp', 'ektpbu',
        'fakedana', 'buatfakedana', 'fkdn',
        'fakebankjago', 'buatfakebankjago', 'fkbnjg',
        'fakeatm', 'buatfakeatm', 'fktm',
        'boardingpass', 'buatboardingpass', 'brdnss',
        'fakecall', 'buatfakecall', 'fkcll',
        'fakestory', 'buatfakestory', 'fkstry',
        'faketweet', 'buatfaketweet', 'fktwt',
        'fakesertifikat', 'buatfakesertifikat', 'fksrkt',
        'iqcpink', 'buatiqcpink', 'iqcpnk',
        'iqcmerah', 'buatiqcmerah', 'iqcmrh',
        'iqcwindows', 'buatiqcwindows', 'iqcwws',
        'buatquotes', 'buatquotesid', 'btqts',
        'commentquote', 'buatcommentquote', 'cmmnqt',
        'codesnap', 'buatcodesnap', 'cdsnp',
        'kwitansi', 'buatkwitansi', 'kwtns',
        'nokia', 'buatnokia', 'noki',
        'pakustad', 'buatpakustad', 'pkstd'
    ],

    async execute(ctx) {
        const { sock, m, command, Reply, usedPrefix, uploadUniversalTourl } = ctx;

        const pfx = usedPrefix || '.';
        const cmd = String(command || '').toLowerCase();
        const raw = extractRawArgs(ctx);
        const parts = raw.split('|').map((s) => s.trim());
        const tz = global.db?.settings?.timezone || global.timezone || 'Asia/Jakarta';
        const now = moment().tz(tz);
        const userName = m.pushName || 'User';

        try {
            // 1. EKTP
            if (cmd === 'ektp') {
                if (!raw || !raw.includes('|')) {
                    return Reply(`🪪 Format: \`${pfx}ektp NIK | Nama | Tempat, Tgl Lahir\` *(kirim/reply pas foto)*\nContoh: \`${pfx}ektp 3322010101000001 | Fauzan | SEMARANG, 01-01-2000\``);
                }
                let photoBuf = await getInputImageBuffer(ctx);
                if (!photoBuf) photoBuf = await getAvatarBuffer(sock, m.quoted?.sender || m.sender);
                if (!photoBuf) return Reply(`🪪 Harap kirim atau reply pas foto dengan perintah \`${pfx}ektp\``);

                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const nik = parts[0] || `33${Math.floor(10000000000000 + Math.random() * 89999999999999)}`;
                const nama = parts[1] || userName;
                const ttl = parts[2] || 'SEMARANG, 01-01-2000';
                const buffer = await renderEktp(nik, nama, ttl, photoBuf);
                await sock.sendMessage(m.chat, { image: buffer, caption: '🪪 *E-KTP*' }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 2. FAKEDANA
            if (cmd === 'fakedana') {
                const nominal = raw.replace(/[^0-9]/g, '');
                if (!nominal) return Reply(`💙 Format: \`${pfx}fakedana 100000\``);
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const saldo = Number(nominal).toLocaleString('id-ID');
                const buffer = await renderFakeDana(saldo);
                await sock.sendMessage(m.chat, { image: buffer, caption: `💙 *Fake Saldo DANA:* Rp ${saldo}` }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 3. FAKEBANKJAGO
            if (cmd === 'fakebankjago') {
                const splitComma = raw.includes('|') ? parts : raw.split(',').map((s) => s.trim());
                const nama = splitComma[0];
                const nominalRaw = (splitComma[1] || '').replace(/[^0-9]/g, '');
                if (!nama || !nominalRaw) {
                    return Reply(`💛 Format: \`${pfx}fakebankjago Nama,1500000\` atau \`${pfx}fakebankjago Nama | 1500000\``);
                }
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const saldo = Number(nominalRaw).toLocaleString('id-ID');
                const h = now.hour();
                let waktu = 'Malam';
                if (h >= 4 && h < 11) waktu = 'Pagi';
                else if (h >= 11 && h < 15) waktu = 'Siang';
                else if (h >= 15 && h < 18) waktu = 'Sore';
                const buffer = await renderFakeBankJago(saldo, `Selamat ${waktu}, ${nama}`);
                await sock.sendMessage(m.chat, { image: buffer, caption: `💛 *Fake Bank Jago:* Rp ${saldo}` }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 4. FAKEATM
            if (cmd === 'fakeatm') {
                if (!raw) return Reply(`💳 Format: \`${pfx}fakeatm Nama | Bank\`\nContoh: \`${pfx}fakeatm ${userName} | BCA\``);
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const nama = parts[0] || userName;
                const bank = parts[1] || 'BCA';
                const buffer = await renderFakeAtm(nama, bank);
                await sock.sendMessage(m.chat, { image: buffer, caption: `💳 *Fake Kartu ATM*\n> ◦ *Nama :* ${nama}\n> ◦ *Bank :* ${bank}` }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 5. BOARDINGPASS (Elysia zelapi.eu.cc)
            if (cmd === 'boardingpass') {
                if (!raw) return Reply(`🚀 Format: \`${pfx}boardingpass Nama\`\nContoh: \`${pfx}boardingpass Alex\``);
                await sock.sendMessage(m.chat, { react: { text: '🎫', key: m.key } }).catch(() => {});
                const res = await axios.get('https://zelapi.eu.cc/canvas/boardingpass', {
                    params: {
                        name: parts[0] || raw,
                        apikey: global.zelapiKey || process.env.ZELAPI_KEY || 'zelapi-u43ihyj'
                    },
                    responseType: 'arraybuffer',
                    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
                    timeout: 25000
                });
                const buffer = assertImageBuffer(Buffer.from(res.data), res.headers?.['content-type'] || '');
                await sock.sendMessage(m.chat, { image: buffer, caption: `🚀 *NASA Boarding Pass* — ${parts[0] || raw}` }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 6. FAKECALL (Elysia my.izuka-api.xyz Android/iOS)
            if (cmd === 'fakecall') {
                const iosMatch = /^ios\s+/i.exec(raw);
                const isIos = Boolean(iosMatch);
                const bodyText = iosMatch ? raw.slice(iosMatch[0].length).trim() : raw;
                if (!bodyText || !bodyText.includes('|')) {
                    return Reply(
                        `📞 *FAKE CALL*\n> Android: \`${pfx}fakecall Nama | 03:33:33\`\n> iOS: \`${pfx}fakecall ios Nama | 12:00:00\`\n*(opsional kirim/reply foto)*`
                    );
                }
                const [nama, durasi] = bodyText.split('|').map((s) => s.trim());
                if (!nama || !durasi) return Reply('⚠️ Nama dan durasi tidak boleh kosong.');

                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                let avatarBuf = await getInputImageBuffer(ctx);
                if (!avatarBuf) avatarBuf = await getAvatarBuffer(sock, m.quoted?.sender || m.sender);

                const form = new FormData();
                form.append('avatarUrl', avatarBuf, { filename: 'avatar.jpg', contentType: 'image/jpeg' });
                form.append('name', nama);
                form.append('duration', durasi);

                const endpoint = isIos ? 'fakecall-ios' : 'fakecall-android';
                const res = await axios.post(`https://my.izuka-api.xyz/api/canvas/${endpoint}`, form, {
                    headers: form.getHeaders(),
                    responseType: 'arraybuffer',
                    timeout: 30000
                });
                const buffer = assertImageBuffer(Buffer.from(res.data), res.headers?.['content-type'] || '');
                await sock.sendMessage(m.chat, { image: buffer, caption: `📞 *Fake Call (${isIos ? 'iOS' : 'Android'})* — ${nama}` }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 7. FAKESTORY (Elysia Instagram story Canvas)
            if (cmd === 'fakestory') {
                const imgBuf = await getInputImageBuffer(ctx);
                if (!imgBuf) return Reply(`📷 Kirim/reply gambar dengan caption \`${pfx}fakestory Nama\``);
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const uname = raw || userName;
                const avBuf = await getAvatarBuffer(sock, m.quoted?.sender || m.sender);
                const buffer = await renderFakeStory(uname, avBuf, imgBuf, imgBuf);
                await sock.sendMessage(m.chat, { image: buffer, caption: `📸 *Fake Story* — ${uname}` }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 8. FAKETWEET (Elysia obscuraworks API + fallback lokal Canvas, fix 2-part & 3-part)
            if (cmd === 'faketweet') {
                if (!raw) return Reply(`🐦 Format:\n> \`${pfx}faketweet Nama | @username | Isi tweet\`\n> atau \`${pfx}faketweet Nama | Isi tweet\``);
                let name = userName;
                let handle = `@${userName.toLowerCase().replace(/\s+/g, '')}`;
                let tweetBody = raw;
                if (parts.length >= 3) {
                    name = parts[0] || userName;
                    handle = parts[1] || handle;
                    tweetBody = parts.slice(2).join(' | ');
                } else if (parts.length === 2) {
                    name = parts[0] || userName;
                    handle = `@${name.toLowerCase().replace(/\s+/g, '')}`;
                    tweetBody = parts[1];
                }

                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                let avatarBuf = await getInputImageBuffer(ctx);
                if (!avatarBuf) avatarBuf = await getAvatarBuffer(sock, m.quoted?.sender || m.sender);

                let outBuffer = null;
                const obscuraKey = global.obscuraApiKey || process.env.OBSCURA_API_KEY;
                if (obscuraKey) {
                    try {
                        const avatarUrl = avatarBuf
                            ? await uploadTempImage(avatarBuf, 'avatar.jpg', 'image/jpeg', uploadUniversalTourl)
                            : 'https://img1.pixhost.to/images/10801/670256545_upload.jpg';
                        const r = await axios.post('https://api.obscuraworks.org/api/maker/tweet', {
                            text: tweetBody,
                            avatar: avatarUrl,
                            name,
                            username: handle.replace(/^@/, ''),
                            theme: 'dim',
                            verified: 'true',
                            retweets: '0',
                            likes: '0',
                            client: 'Twitter for iPhone'
                        }, {
                            headers: {
                                Accept: 'application/json, image/*',
                                Authorization: `Bearer ${obscuraKey}`,
                                'Content-Type': 'application/json'
                            },
                            responseType: 'arraybuffer',
                            timeout: 20000
                        });
                        outBuffer = assertImageBuffer(Buffer.from(r.data), r.headers?.['content-type'] || '');
                    } catch (_) {}
                }

                if (!outBuffer) {
                    outBuffer = await renderFakeTweetLocal(name, handle, tweetBody, avatarBuf, now.format('HH:mm · DD MMM YYYY'));
                }

                await sock.sendMessage(m.chat, { image: outBuffer, caption: `🐦 *Fake Tweet* — ${name}` }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 9. FAKESERTIFIKAT
            if (cmd === 'fakesertifikat') {
                if (!raw) return Reply(`🏅 Format: \`${pfx}fakesertifikat Nama | Penghargaan\``);
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const nama = parts[0] || userName;
                const penghargaan = parts[1] || AWARDS[Math.floor(Math.random() * AWARDS.length)];
                const buffer = await renderFakeSertifikat(nama, penghargaan);
                await sock.sendMessage(m.chat, { image: buffer, caption: `🏅 *Fake Sertifikat*\n> ◦ *Nama :* ${nama}\n> ◦ *Penghargaan :* ${penghargaan}` }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 10. IQCPINK
            if (cmd === 'iqcpink') {
                if (!raw) return Reply(`🩷 Masukkan teks! Contoh: \`${pfx}iqcpink Halo lagi ngapain?\``);
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const buffer = await renderIqcPink(raw, now.format('HH.mm'));
                await sock.sendMessage(m.chat, { image: buffer, mimetype: 'image/png' }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 11. IQCMERAH
            if (cmd === 'iqcmerah') {
                if (!raw) return Reply(`🔴 Masukkan teks! Contoh: \`${pfx}iqcmerah Halo lagi ngapain?\``);
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const buffer = await renderIQCMerah(raw, now.format('HH.mm'));
                await sock.sendMessage(m.chat, { image: buffer, mimetype: 'image/png' }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 12. IQCWINDOWS
            if (cmd === 'iqcwindows') {
                const msgText = raw.replace(/\s+/g, ' ').trim();
                if (!msgText) return Reply(`🪟 Masukkan teks! Contoh: \`${pfx}iqcwindows padahal cuma std kirian\``);
                if (msgText.length > 120) return Reply('❌ Teks terlalu panjang (maksimal 120 huruf).');
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const photoBuf = await getInputImageBuffer(ctx);
                const buffer = await renderIqcWindows(msgText, photoBuf);
                await sock.sendMessage(m.chat, { image: buffer, caption: '🪟 *IQC Windows*' }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 13. BUATQUOTES (Elysia anime quote Canvas)
            if (cmd === 'buatquotes') {
                if (!raw) return Reply(`✨ Format: \`${pfx}buatquotes [id 1-5] | Teks | [Nama]\`\nContoh: \`${pfx}buatquotes 2 | Tetaplah hidup walau tidak berguna | ${userName}\``);
                let bgId = 1;
                let qText = raw;
                let author = userName;
                if (parts.length >= 2 && /^[1-9]\d*$/.test(parts[0]) && QUOTES_BACKGROUNDS[Number(parts[0])]) {
                    bgId = Number(parts[0]);
                    qText = parts[1] || '';
                    author = parts[2] || userName;
                } else if (parts.length >= 2) {
                    qText = parts[0];
                    author = parts[1] || userName;
                }
                if (!qText) return Reply('⚠️ Teks quote tidak boleh kosong.');

                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const buffer = await renderBuatQuotes(bgId, qText, author);
                await sock.sendMessage(m.chat, { image: buffer, caption: `✨ *Quote* — ${author}` }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 14. COMMENTQUOTE (Elysia flag comment quote Canvas)
            if (cmd === 'commentquote') {
                if (!raw) return Reply(`💬 Format: \`${pfx}commentquote Teks | Nama | KodeNegara(ID/JP/US)\``);
                const qText = parts[0] || raw;
                const nama = parts[1] || userName;
                const country = (parts[2] || 'ID').toUpperCase().slice(0, 2);
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const buffer = await renderCommentQuote({ text: qText, name: nama, country });
                await sock.sendMessage(m.chat, { image: buffer, caption: `💬 *Comment Quote* — ${nama}` }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 15. CODESNAP (Elysia carbonara.solopov.dev/api/cook dengan newline utuh)
            if (cmd === 'codesnap') {
                if (!raw) return Reply(`💻 Reply atau ketik kode! Contoh:\n\`${pfx}codesnap console.log("Hello ASTA!");\``);
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const form = new FormData();
                form.append('code', raw);
                const res = await axios.post('https://carbonara.solopov.dev/api/cook', form, {
                    headers: { ...form.getHeaders(), Accept: 'image/png' },
                    responseType: 'arraybuffer',
                    timeout: 30000
                });
                const buffer = assertImageBuffer(Buffer.from(res.data), res.headers?.['content-type'] || '');
                await sock.sendMessage(m.chat, { image: buffer, caption: '💻 *CodeSnap*' }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 16. KWITANSI (Elysia docgen pure PDF)
            if (cmd === 'kwitansi') {
                if (!raw || parts.length < 3) {
                    return Reply(`🧾 Format: \`${pfx}kwitansi Dari | Jumlah | Untuk Pembayaran | [Penerima] | [Kota]\`\nContoh: \`${pfx}kwitansi Budi Santoso | 2,5jt | Pembayaran jasa desain | Andi | Bandung\``);
                }
                const dari = parts[0] || userName;
                const jumlah = parseMoney(parts[1]);
                const untuk = parts[2] || 'Pembayaran Produk / Jasa';
                const penerima = parts[3] || '';
                const kota = parts[4] || '';
                if (!jumlah || jumlah <= 0) return Reply('⚠️ Jumlah nominal kwitansi tidak valid.');

                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const pdfBuf = await renderKwitansiPdf({
                    dari: dari.slice(0, 80),
                    jumlah,
                    untuk: untuk.slice(0, 220),
                    penerima: penerima.slice(0, 40),
                    kota: kota.slice(0, 30)
                });
                const slug = dari.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'dokumen';
                await sock.sendMessage(m.chat, {
                    document: pdfBuf,
                    mimetype: 'application/pdf',
                    fileName: `kwitansi-${slug}.pdf`,
                    caption: `🧾 *Kwitansi ${rp(jumlah)}*\n_${cap(terbilang(jumlah))} rupiah_`
                }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 17. NOKIA (Elysia nokia.js)
            if (cmd === 'nokia') {
                if (!raw) return Reply(`📟 Format: \`${pfx}nokia Nama | Pesan\`\nContoh: \`${pfx}nokia ${userName} | Sudah makan belum?\``);
                const nama = parts.length >= 2 ? parts[0] : userName;
                const msgText = parts.length >= 2 ? parts.slice(1).join(' | ') : raw;
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const buffer = await renderNokia(nama, msgText);
                await sock.sendMessage(m.chat, { image: buffer, caption: `📱 *Pesan Nokia dari ${nama}*` }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 18. PAKUSTAD (Elysia api.cuki.biz.id)
            if (cmd === 'pakustad') {
                if (!raw) return Reply(`🕌 Format: \`${pfx}pakustad Pertanyaan\`\nContoh: \`${pfx}pakustad kenapa aku ganteng\``);
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const apiUrl = `https://api.cuki.biz.id/api/canvas/ustadz?apikey=${encodeURIComponent(global.cukiApiKey || 'cuki-x')}&text=${encodeURIComponent(raw)}`;
                const res = await axios.get(apiUrl, { timeout: 25000 });
                const imgUrl = res.data?.results?.url || res.data?.result?.url || res.data?.url;
                if (!imgUrl) throw new Error(res.data?.message || 'API Pak Ustad tidak mengembalikan gambar.');
                const imgRes = await axios.get(imgUrl, { responseType: 'arraybuffer', timeout: 25000 });
                const buffer = assertImageBuffer(Buffer.from(imgRes.data), imgRes.headers?.['content-type'] || '');
                await sock.sendMessage(m.chat, { image: buffer, caption: `🕌 *Tanya Pak Ustad*\n> ${raw}` }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }
        } catch (err) {
            console.error(`[CanvasSuite:${cmd}]`, err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal memproses \`${pfx}${cmd}\`: ${err?.message || err}`);
        }

        return false;
    }
};
