import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BAILEYS_DIR = path.join(ROOT, 'node_modules', 'baileys', 'lib', 'Utils');
const MARKER = '/* ASTA_ANDROID_PATCH */';

function patchBrowserUtils(filePath) {
    if (!fs.existsSync(filePath)) return false;
    let src = fs.readFileSync(filePath, 'utf8');
    if (src.includes(MARKER) || /\bandroid\s*:/.test(src)) return false;

    const anchor = /export\s+const\s+Browsers\s*=\s*\{/;
    if (!anchor.test(src)) return false;

    src = src.replace(
        anchor,
        `export const Browsers = {\n    ${MARKER}\n    android: (version = '13') => ['Android', 'Android', String(version || '13')],\n    SMB_ANDROID: ['SMB Android', 'Android', '13'],`
    );
    fs.writeFileSync(filePath, src, 'utf8');
    return true;
}

function patchValidateConnection(filePath) {
    if (!fs.existsSync(filePath)) return false;
    let src = fs.readFileSync(filePath, 'utf8');
    if (src.includes(MARKER)) return false;

    let changed = false;

    const platformTypeAnchor = /const\s+getPlatformType\s*=\s*\(platform\)\s*=>\s*\{/;
    if (platformTypeAnchor.test(src) && !/ANDROID_PHONE/.test(src)) {
        src = src.replace(
            platformTypeAnchor,
            `const getPlatformType = (platform) => {\n    ${MARKER}\n    const upper = String(platform || '').toUpperCase();\n    if (upper === 'ANDROID' || upper === 'ANDROID_PHONE') return proto.DeviceProps.PlatformType.ANDROID_PHONE;`
        );
        changed = true;
    }

    const userAgentPlatformAnchor = /platform:\s*proto\.ClientPayload\.UserAgent\.Platform\.WEB\b/;
    if (userAgentPlatformAnchor.test(src)) {
        src = src.replace(
            userAgentPlatformAnchor,
            `platform: (() => {\n            const b0 = String(config.browser?.[0] || '').toLowerCase();\n            const b1 = String(config.browser?.[1] || '').toLowerCase();\n            if (b0.includes('smb') && b1 === 'android' && proto.ClientPayload.UserAgent.Platform.SMB_ANDROID !== undefined) return proto.ClientPayload.UserAgent.Platform.SMB_ANDROID;\n            if (b1 === 'android' && proto.ClientPayload.UserAgent.Platform.ANDROID !== undefined) return proto.ClientPayload.UserAgent.Platform.ANDROID;\n            return proto.ClientPayload.UserAgent.Platform.WEB;\n        })()`
        );
        changed = true;
    }

    if (changed) {
        fs.writeFileSync(filePath, src, 'utf8');
    }
    return changed;
}

export function applyBaileysAndroidPatch() {
    if (!fs.existsSync(BAILEYS_DIR)) {
        console.log('[patch-baileys] skip: node_modules/baileys belum terpasang.');
        return { skipped: true, patched: [] };
    }

    const patched = [];
    if (patchBrowserUtils(path.join(BAILEYS_DIR, 'browser-utils.js'))) {
        patched.push('browser-utils.js');
    }
    if (patchValidateConnection(path.join(BAILEYS_DIR, 'validate-connection.js'))) {
        patched.push('validate-connection.js');
    }

    if (patched.length) {
        console.log(`[patch-baileys] diterapkan ke: ${patched.join(', ')}`);
    } else {
        console.log('[patch-baileys] sudah terpasang / tidak ada perubahan.');
    }
    return { skipped: false, patched };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    try {
        applyBaileysAndroidPatch();
    } catch (err) {
        console.warn('[patch-baileys] peringatan:', err?.message || err);
    }
}
