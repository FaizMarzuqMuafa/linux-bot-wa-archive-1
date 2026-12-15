import fs from 'node:fs';
import path from 'node:path';
import chalk from 'chalk';
import figlet from 'figlet';
import * as botCtx from './context.js';
import { DEFAULT_IDENTITY } from '../config/identity.js';

const BANNER_GRADIENT = ['#DC2626', '#991B1B', '#F59E0B'];

function resolveFigletFont(fontName) {
    try {
        const figletEntry = path.join(process.cwd(), 'node_modules', 'figlet', 'fonts', `${fontName}.flf`);
        if (fs.existsSync(figletEntry)) return fontName;
    } catch (_) {}
    return 'Standard';
}

function stripAnsi(str) {
    return String(str || '').replace(/\x1b\[[0-9;]*m/g, '');
}

function fitVisible(str, maxWidth) {
    const clean = String(str || '');
    if (clean.length <= maxWidth) return clean;
    if (maxWidth <= 1) return clean.slice(0, maxWidth);
    return clean.slice(0, maxWidth - 1) + '…';
}

function padBoxRow(styledText, innerWidth, borderFn) {
    const visLen = stripAnsi(styledText).length;
    const pad = Math.max(0, innerWidth - visLen);
    return borderFn('│') + styledText + ' '.repeat(pad) + borderFn('│');
}

function centerBoxRow(styledText, innerWidth, borderFn) {
    const visLen = stripAnsi(styledText).length;
    const totalPad = Math.max(0, innerWidth - visLen);
    const leftPad = Math.floor(totalPad / 2);
    const rightPad = totalPad - leftPad;
    return borderFn('│') + ' '.repeat(leftPad) + styledText + ' '.repeat(rightPad) + borderFn('│');
}

function printBanner() {
    const pkg = (() => {
        try { return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')); } catch (_) { return {}; }
    })();
    const id = botCtx.getBotIdentity();
    const bannerTitle = String(id.asciiName || id.botname || 'ASTA').trim() || 'ASTA';
    const fontName = resolveFigletFont(id.asciiFont || 'ANSI Shadow');
    let artLines = [];
    try {
        const raw = figlet.textSync(bannerTitle.toUpperCase(), { font: fontName, horizontalLayout: 'default' });
        artLines = raw.split('\n').filter((l) => l.trim().length > 0);
    } catch (_) {
        artLines = [bannerTitle.toUpperCase()];
    }

    const maxArtWidth = Math.max(...artLines.map((l) => l.length), 0);
    const innerWidth = Math.max(48, Math.min(72, maxArtWidth + 4));
    const b = chalk.hex('#475569');
    const rule = '─'.repeat(innerWidth);
    const out = ['', b(`╭${rule}╮`), padBoxRow('', innerWidth, b)];

    artLines.forEach((line, idx) => {
        const trimmed = fitVisible(line, innerWidth - 2);
        const colorHex = BANNER_GRADIENT[Math.min(idx, BANNER_GRADIENT.length - 1)];
        out.push(centerBoxRow(chalk.hex(colorHex).bold(trimmed), innerWidth, b));
    });

    const tagline = String(DEFAULT_IDENTITY?.project?.tagline || '5-Leaf Grimoire • Anti-Magic System').trim();
    if (tagline) {
        out.push(centerBoxRow(chalk.hex('#F59E0B')(fitVisible(tagline, innerWidth - 4)), innerWidth, b));
    }

    const ownerTxt = `${id.namaOwner || 'Alfredo Philia'} (${id.owner || '-'})`;
    const dbMode = botCtx.getStorageMode ? (botCtx.getStorageMode() === 'mongodb' ? 'MongoDB Cloud' : 'Local JSON') : 'Local JSON';
    const modeTxt = `${global.db?.settings?.isPublic === false ? 'Self' : 'Public'} • ${global.db?.settings?.prefixMode === 'single' ? `Single (${global.db?.settings?.prefix || '.'})` : 'Multi Prefix'}`;

    out.push(padBoxRow('', innerWidth, b));
    out.push(b(`├${rule}┤`));
    out.push(padBoxRow('  ' + chalk.hex('#94A3B8')('Engine   : ') + chalk.white('Baileys Multi-Device (WhiskeySockets/Baileys v7)'), innerWidth, b));
    out.push(padBoxRow('  ' + chalk.hex('#94A3B8')('Owner    : ') + chalk.white(fitVisible(ownerTxt, innerWidth - 13)), innerWidth, b));
    out.push(padBoxRow('  ' + chalk.hex('#94A3B8')('Runtime  : ') + chalk.white(fitVisible(`Node ${process.version} • v${pkg.version || '2.1.1'}`, innerWidth - 13)), innerWidth, b));
    out.push(padBoxRow('  ' + chalk.hex('#94A3B8')('Mode     : ') + chalk.white(fitVisible(modeTxt, innerWidth - 13)), innerWidth, b));
    out.push(padBoxRow('  ' + chalk.hex('#94A3B8')('Storage  : ') + chalk.white(fitVisible(dbMode, innerWidth - 13)), innerWidth, b));
    out.push(b(`╰${rule}╯`), '');
    console.log(out.join('\n'));
}

export {
    resolveFigletFont,
    stripAnsi,
    fitVisible,
    padBoxRow,
    centerBoxRow,
    printBanner
};

export default {
    resolveFigletFont,
    stripAnsi,
    fitVisible,
    padBoxRow,
    centerBoxRow,
    printBanner
};
