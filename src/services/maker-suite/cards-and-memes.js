import fs from 'node:fs';
import path from 'node:path';
import axios from 'axios';
import { loadCanvasLib } from '../maker-helpers.js';
let createCanvas, loadImage, GlobalFonts, Path2D;
async function ensureCanvasLib() {
    if (!createCanvas) {
        ({ createCanvas, loadImage, GlobalFonts, Path2D } = await loadCanvasLib());
    }
}

import {
    CACHE_DIR,
    canvasRoundedRectPath,
    canvasDrawAvatar,
    ensureCachedFile
} from '../maker-helpers.js';

try {
    const epepPath = path.join(process.cwd(), 'assets', 'fonts', 'Epep.ttf');
    if (fs.existsSync(epepPath)) GlobalFonts.registerFromPath(epepPath, 'CartoonVibes');
} catch (_) {}

function wrapLines(ctx, text, maxWidth) {
    const paragraphs = String(text || '').split(/\r?\n/);
    const lines = [];
    for (const para of paragraphs) {
        const words = para.split(/\s+/).filter(Boolean);
        if (!words.length) {
            lines.push('');
            continue;
        }
        let line = '';
        for (const w of words) {
            const test = line ? `${line} ${w}` : w;
            if (ctx.measureText(test).width > maxWidth && line) {
                lines.push(line);
                line = w;
            } else {
                line = test;
            }
        }
        if (line) lines.push(line);
    }
    return lines;
}

async function renderEktp(nik, nama, ttl, pasPhotoBuf) {
    await ensureCanvasLib();
    const templateUrl = 'https://raw.githubusercontent.com/BochilGaming/games-wabot/master/src/image/ektp.png';
    const bgPath = await ensureCachedFile(templateUrl, 'templates/ektp.png');
    const template = await loadImage(bgPath);
    const pasPhoto = await loadImage(pasPhotoBuf);

    const width = 850;
    const height = 530;
    const radius = 20;

    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#F0F0F0';
    canvasRoundedRectPath(ctx, 0, 0, width, height, radius);
    ctx.fill();
    ctx.drawImage(template, 0, 0, width, height);

    ctx.fillStyle = 'black';
    ctx.font = 'bold 25px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PROVINSI JAWA TENGAH', width / 2, 45);
    ctx.fillText('KABUPATEN SEMARANG', width / 2, 75);

    ctx.textAlign = 'left';
    ctx.font = '35px "Courier New", monospace';
    ctx.fillText(String(nik || '3322010101000001').slice(0, 18), 205, 140);

    ctx.font = 'bold 20px Arial, sans-serif';
    const valueX = 225;
    ctx.fillText(String(nama || 'NAMA ANDA').toUpperCase().slice(0, 28), valueX, 180);
    ctx.fillText(String(ttl || 'SEMARANG, 01-01-2000').toUpperCase().slice(0, 28), valueX, 205);
    ctx.fillText('LAKI-LAKI', valueX, 230);
    ctx.fillText('-', 550, 230);
    ctx.fillText('JL. MAWAR NO. 1', valueX, 255);
    ctx.fillText('001/001', valueX, 282);
    ctx.fillText('DESA MAWAR', valueX, 307);
    ctx.fillText('KEC. MAWAR', valueX, 332);
    ctx.fillText('ISLAM', valueX, 358);
    ctx.fillText('BELUM KAWIN', valueX, 383);
    ctx.fillText('PELAJAR/MAHASISWA', valueX, 409);
    ctx.fillText('WNI', valueX, 434);
    ctx.fillText('SEUMUR HIDUP', valueX, 459);

    const photoX = 635;
    const photoY = 150;
    const photoWidth = 180;
    const photoHeight = 240;

    const photoCanvas = createCanvas(photoWidth, photoHeight);
    const photoCtx = photoCanvas.getContext('2d');
    photoCtx.fillStyle = '#FF0000';
    photoCtx.fillRect(0, 0, photoWidth, photoHeight);

    const aspectRatio = pasPhoto.width / pasPhoto.height;
    let srcWidth, srcHeight, srcX, srcY;
    if (aspectRatio > photoWidth / photoHeight) {
        srcHeight = pasPhoto.height;
        srcWidth = srcHeight * (photoWidth / photoHeight);
        srcX = (pasPhoto.width - srcWidth) / 2;
        srcY = 0;
    } else {
        srcWidth = pasPhoto.width;
        srcHeight = srcWidth * (photoHeight / photoWidth);
        srcX = 0;
        srcY = (pasPhoto.height - srcHeight) / 2;
    }
    photoCtx.drawImage(pasPhoto, srcX, srcY, srcWidth, srcHeight, 0, 0, photoWidth, photoHeight);
    ctx.drawImage(photoCanvas, photoX, photoY, photoWidth, photoHeight);

    ctx.textAlign = 'center';
    ctx.font = '16px Arial, sans-serif';
    ctx.fillText('KABUPATEN SEMARANG', photoX + photoWidth / 2, photoY + photoHeight + 35);
    ctx.fillText('01-01-2024', photoX + photoWidth / 2, photoY + photoHeight + 60);

    const signName = String(nama || 'User').split(' ')[0];
    ctx.font = 'italic 36px "Times New Roman", serif';
    ctx.fillText(signName, photoX + photoWidth / 2, photoY + photoHeight + 110);

    return canvas.encode('png');
}

async function renderFakeDana(angka) {
    await ensureCanvasLib();
    const bgPath = await ensureCachedFile('https://raw.githubusercontent.com/uploader762/dat3/main/uploads/9c18e0-1772932032348.jpg', 'templates/fakedana-bg.jpg');
    const logoPath = await ensureCachedFile('https://raw.githubusercontent.com/uploader762/dat3/main/uploads/d0f081-1772929197100.png', 'templates/fakedana-logo.png');
    const bg = await loadImage(bgPath);
    const logo = await loadImage(logoPath);

    const canvas = createCanvas(bg.width, bg.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bg, 0, 0);

    ctx.font = '205px CartoonVibes, sans-serif';
    ctx.fillStyle = 'white';
    ctx.textBaseline = 'top';

    const x = 664;
    const y = 293;
    ctx.fillText(angka, x, y);

    const textWidth = ctx.measureText(angka).width;
    const logoX = x + textWidth + 11;
    const logoY = y - 31;
    ctx.drawImage(logo, logoX, logoY, 370, 370);

    return canvas.toBuffer('image/png');
}

async function renderFakeBankJago(saldo, greet) {
    await ensureCanvasLib();
    const bgUrl = 'https://raw.githubusercontent.com/uploader762/dat2/main/uploads/52e39f-1773064858080.jpg';
    const fontUrl = 'https://raw.githubusercontent.com/uploader762/dat2/main/uploads/49bbd8-1773045557233.otf';
    const font2Url = 'https://raw.githubusercontent.com/uploader762/dat1/main/uploads/203827-1773063086445.ttf';

    const font1 = await ensureCachedFile(fontUrl, 'fonts/Fontspring-DEMO-ceraroundpro-medium.otf').catch(() => null);
    const font2 = await ensureCachedFile(font2Url, 'fonts/Roboto_Medium.ttf').catch(() => null);
    const bgPath = await ensureCachedFile(bgUrl, 'templates/fakebankjago-bg.jpg');

    if (font1) try { GlobalFonts.registerFromPath(font1, 'CustomFont'); } catch (_) {}
    if (font2) try { GlobalFonts.registerFromPath(font2, 'GreetingFont'); } catch (_) {}

    const bg = await loadImage(bgPath);
    const canvas = createCanvas(bg.width, bg.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bg, 0, 0, bg.width, bg.height);

    const baseX = 2470;
    const baseY = 894;
    ctx.font = '125px CustomFont, sans-serif';
    ctx.fillStyle = 'black';

    const numberWidth = ctx.measureText(saldo).width;
    const numberX = baseX - numberWidth;
    ctx.fillText(saldo, numberX, baseY);

    const rpText = 'Rp';
    const rpWidth = ctx.measureText(rpText).width;
    ctx.fillText(rpText, numberX - rpWidth - 4, baseY);

    ctx.font = '93px GreetingFont, sans-serif';
    ctx.fillStyle = 'gray';
    ctx.fillText(greet, 98, 86);

    return canvas.toBuffer('image/png');
}

async function renderFakeAtm(nama, bank) {
    await ensureCanvasLib();
    let template = null;
    try {
        const res = await axios.get('https://i.imgur.com/atm-template.png', { responseType: 'arraybuffer', timeout: 8000 });
        template = await loadImage(Buffer.from(res.data));
    } catch (_) {}

    const W = template ? template.width : 820;
    const H = template ? template.height : 500;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');

    if (template) {
        ctx.drawImage(template, 0, 0);
        ctx.font = 'bold 14px Arial, sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.fillText(bank.toUpperCase(), 50, 80);
        ctx.font = 'bold 16px Arial, sans-serif';
        ctx.fillText(nama.toUpperCase(), 50, 180);
        const cardNo = '**** **** **** ' + String(Math.floor(Math.random() * 10000)).padStart(4, '0');
        ctx.font = '18px Arial, sans-serif';
        ctx.fillText(cardNo, 50, 230);
        const expired = `Valid Thru: ${Math.floor(Math.random() * 12 + 1)}/${new Date().getFullYear() + 5}`;
        ctx.font = '10px Arial, sans-serif';
        ctx.fillText(expired, 50, 260);
    } else {
        const grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(0.5, '#1e3a8a');
        grad.addColorStop(1, '#312e81');
        canvasRoundedRectPath(ctx, 0, 0, W, H, 32);
        ctx.fillStyle = grad;
        ctx.fill();

        // EMV Chip
        ctx.fillStyle = '#fbbf24';
        canvasRoundedRectPath(ctx, 64, 150, 95, 72, 12);
        ctx.fill();
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px Arial, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(bank.toUpperCase().slice(0, 16), W - 60, 82);

        const cardNo = '4532  8910  ****  ' + String(Math.floor(1000 + Math.random() * 9000));
        ctx.textAlign = 'left';
        ctx.font = 'bold 36px "Courier New", monospace';
        ctx.fillText(cardNo, 64, 305);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '18px Arial, sans-serif';
        const exp = `${String(Math.floor(Math.random() * 12 + 1)).padStart(2, '0')}/${String((new Date().getFullYear() + 5)).slice(-2)}`;
        ctx.fillText(`VALID THRU  ${exp}`, 64, 355);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 28px Arial, sans-serif';
        ctx.fillText(nama.toUpperCase().slice(0, 26), 64, 425);
    }

    return canvas.toBuffer('image/png');
}

async function renderFakeSertifikat(nama, penghargaan) {
    await ensureCanvasLib();
    let template = null;
    try {
        const res = await axios.get('https://i.imgur.com/sertifikat-template.png', { responseType: 'arraybuffer', timeout: 8000 });
        template = await loadImage(Buffer.from(res.data));
    } catch (_) {}

    const W = template ? template.width : 1000;
    const H = template ? template.height : 700;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');

    if (template) {
        ctx.drawImage(template, 0, 0);
        ctx.font = 'bold 22px "Times New Roman", serif';
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'center';
        ctx.fillText(nama.toUpperCase(), W / 2, 280);
        ctx.font = 'bold 18px "Times New Roman", serif';
        ctx.fillText(penghargaan.toUpperCase(), W / 2, 360);
        ctx.font = '14px "Times New Roman", serif';
        ctx.fillText(new Date().toLocaleDateString('id-ID'), W / 2, 460);
        const certNo = 'CERT-' + Math.random().toString(36).substring(2, 10).toUpperCase();
        ctx.fillText(`No: ${certNo}`, W / 2, 510);
    } else {
        ctx.fillStyle = '#fefce8';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 14;
        ctx.strokeRect(24, 24, W - 48, H - 48);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 3;
        ctx.strokeRect(44, 44, W - 88, H - 88);

        ctx.fillStyle = '#78350f';
        ctx.textAlign = 'center';
        ctx.font = 'bold 46px "Times New Roman", serif';
        ctx.fillText('CERTIFICATE OF ACHIEVEMENT', W / 2, 145);

        ctx.fillStyle = '#451a03';
        ctx.font = '22px "Times New Roman", serif';
        ctx.fillText('Diberikan dengan bangga kepada:', W / 2, 215);

        ctx.fillStyle = '#92400e';
        ctx.font = 'bold 48px "Times New Roman", serif';
        ctx.fillText(nama.toUpperCase().slice(0, 28), W / 2, 295);

        ctx.fillStyle = '#451a03';
        ctx.font = '22px "Times New Roman", serif';
        ctx.fillText('Atas pencapaian luar biasa sebagai:', W / 2, 370);

        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 30px "Times New Roman", serif';
        const lines = wrapLines(ctx, penghargaan.toUpperCase(), 760).slice(0, 3);
        lines.forEach((ln, i) => ctx.fillText(ln, W / 2, 430 + i * 40));

        const certNo = 'CERT-' + Math.random().toString(36).substring(2, 10).toUpperCase();
        ctx.fillStyle = '#78350f';
        ctx.font = '18px "Times New Roman", serif';
        ctx.fillText(`${new Date().toLocaleDateString('id-ID')}  •  No: ${certNo}`, W / 2, 605);
    }

    return canvas.toBuffer('image/png');
}

async function renderFakeStory(username, avatarBuffer, imageTopBuffer, imageBottomBuffer) {
    await ensureCanvasLib();
    const width = 720;
    const height = 1150;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');

    const avatar = avatarBuffer ? await loadImage(avatarBuffer).catch(() => null) : null;
    const imgTop = await loadImage(imageTopBuffer);
    const imgBottom = await loadImage(imageBottomBuffer || imageTopBuffer);

    const drawCoverImage = (img, x, y, w, h) => {
        const imgRatio = img.width / img.height;
        const canvasRatio = w / h;
        let drawW, drawH, drawX, drawY;
        if (imgRatio > canvasRatio) {
            drawH = h;
            drawW = h * imgRatio;
            drawX = x - (drawW - w) / 2;
            drawY = y;
        } else {
            drawW = w;
            drawH = w / imgRatio;
            drawX = x;
            drawY = y - (drawH - h) / 2;
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
        ctx.restore();
    };

    ctx.save();
    ctx.filter = 'blur(30px) brightness(30%)';
    drawCoverImage(imgTop, -40, -40, width + 80, height / 2 + 40);
    drawCoverImage(imgBottom, -40, height / 2, width + 80, height / 2 + 40);
    ctx.restore();

    const cardMarginX = 25;
    const cardMarginY = 60;
    const cardW = width - cardMarginX * 2;
    const cardH = height - cardMarginY * 2;
    const cardX = cardMarginX;
    const cardY = cardMarginY;

    ctx.save();
    canvasRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 35);
    ctx.fillStyle = '#121212';
    ctx.fill();
    ctx.clip();

    const headerHeight = 90;
    if (avatar) {
        canvasDrawAvatar(ctx, avatar, cardX + 20, cardY + 22, 45);
    } else {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(cardX + 42, cardY + 44, 22, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.font = 'bold 18px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(username, cardX + 80, cardY + 45);

    const icons = {
        heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
        comment: 'M21.99 4c0-1.1-.89-2-1.99-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14l4 4-.01-18z',
        share: 'M2.01 21L23 12 2.01 3 2 10l15 2-15 2z',
        options: 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z'
    };

    ctx.save();
    ctx.translate(cardX + cardW - 40, cardY + 45);
    ctx.rotate((90 * Math.PI) / 180);
    ctx.translate(-12, -12);
    ctx.fillStyle = 'white';
    ctx.fill(new Path2D(icons.options));
    ctx.restore();

    const footerHeight = 70;
    const contentAvailableHeight = cardH - headerHeight - footerHeight;
    const singleImageHeight = contentAvailableHeight / 2;
    drawCoverImage(imgTop, cardX, cardY + headerHeight, cardW, singleImageHeight);
    drawCoverImage(imgBottom, cardX, cardY + headerHeight + singleImageHeight, cardW, singleImageHeight);

    const iconY = cardY + cardH - footerHeight / 2;
    const drawSvgOutline = (pathData, x, y, scale) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        ctx.translate(-12, -12);
        ctx.strokeStyle = 'white';
        ctx.lineWidth = 1.8;
        ctx.stroke(new Path2D(pathData));
        ctx.restore();
    };
    drawSvgOutline(icons.heart, cardX + 40, iconY, 1.3);
    drawSvgOutline(icons.comment, cardX + 100, iconY, 1.2);
    drawSvgOutline(icons.share, cardX + 160, iconY, 1.2);

    ctx.restore();
    return canvas.encode('png');
}

async function renderNokia(nama, text) {
    await ensureCanvasLib();
    const bgUrl = 'https://raw.githubusercontent.com/kayzzaoshi-code/Uploader/main/file_1771087955018.jpeg';
    const bgPath = await ensureCachedFile(bgUrl, 'templates/nokia-bg.jpeg');
    const bg = await loadImage(bgPath);

    const canvas = createCanvas(bg.width, bg.height);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bg, 0, 0, canvas.width, canvas.height);

    ctx.font = 'bold 52px "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.fillText(nama, 342, 222);
    ctx.fillStyle = '#e1e5eb';
    ctx.shadowBlur = 3;
    ctx.shadowColor = 'rgba(255, 255, 255, 0.5)';
    ctx.fillText(nama, 340, 220);
    ctx.shadowBlur = 0;

    ctx.font = '32px "Arial Black", sans-serif';
    ctx.fillStyle = 'rgba(20, 20, 20, 0.8)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.shadowBlur = 1;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.3)';

    const lines = wrapLines(ctx, text, 580).slice(0, 6);
    lines.forEach((ln, idx) => ctx.fillText(ln, 90, 300 + idx * 38));

    return canvas.encode('jpeg');
}

async function renderFakeTweetLocal(name, handle, body, avatarBuf, timeStr) {
    await ensureCanvasLib();
    const W = 900;
    const probe = createCanvas(W, 200).getContext('2d');
    probe.font = '30px sans-serif';
    const lines = wrapLines(probe, body, 770).slice(0, 10);
    const H = Math.max(340, 250 + lines.length * 42);

    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#15202b';
    ctx.fillRect(0, 0, W, H);

    const av = avatarBuf ? await loadImage(avatarBuf).catch(() => null) : null;
    if (av) {
        canvasDrawAvatar(ctx, av, 56, 48, 72);
    } else {
        ctx.fillStyle = '#1d9bf0';
        ctx.beginPath();
        ctx.arc(92, 84, 36, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(`${name} ✓`, 148, 76);

    ctx.fillStyle = '#8b98a5';
    ctx.font = '22px sans-serif';
    ctx.fillText(handle.startsWith('@') ? handle : `@${handle}`, 148, 108);

    ctx.fillStyle = '#ffffff';
    ctx.font = '30px sans-serif';
    lines.forEach((ln, i) => ctx.fillText(ln, 56, 170 + i * 42));

    const footY = H - 56;
    ctx.fillStyle = '#8b98a5';
    ctx.font = '20px sans-serif';
    ctx.fillText(`${timeStr} · Twitter for iPhone`, 56, footY - 34);
    ctx.fillText('💬 428    🔁 2.1K    ❤️ 18.9K    📊 240K Views', 56, footY);

    return canvas.toBuffer('image/png');
}

export {
    renderEktp,
    renderFakeDana,
    renderFakeBankJago,
    renderFakeAtm,
    renderFakeSertifikat,
    renderFakeStory,
    renderNokia,
    renderFakeTweetLocal
};
