import { checkCooldown } from './cache.js';
import { logError } from './logger.js';
import { incCommandsExecuted, incCommandErrors } from './metrics.js';
import { createSpamGuard } from './native-bridge.js';

const DEFAULT_COOLDOWN_MS = 1500;
const MSG_CMD_DEDUP_TTL_MS = 30_000;
const BODY_CMD_DEDUP_TTL_MS = 2500;
// maks. 8 command / 10 detik; skor spam >= 70 diblokir
const spamGuard = createSpamGuard(8, 10_000, 70);
const inFlightCommands = new Set();
const recentMsgCmdKeys = new Map();
const recentBodyCmdKeys = new Map();

function markAndCheckRecent(map, key, ttlMs, maxSize = 2000) {
    if (!key) return false;
    const now = Date.now();
    const exp = map.get(key);
    if (exp && exp > now) return true;
    map.set(key, now + ttlMs);
    if (map.size > maxSize) {
        for (const [k, v] of map.entries()) {
            if (v <= now || map.size > maxSize) map.delete(k);
            if (map.size <= maxSize * 0.8) break;
        }
    }
    return false;
}

function formatReadableError(err) {
    if (!err) return 'Kesalahan tidak diketahui';
    const status = err?.response?.status ? `HTTP ${err.response.status}` : '';
    const code = err?.code ? String(err.code) : '';
    let rawMsg = String(err?.response?.data?.message || err?.response?.data?.error || err?.message || err)
        .replace(/([?&](?:apikey|api_key|token|key|auth)=)[^&\s]+/gi, '$1***')
        .trim();
    if (rawMsg.length > 260) rawMsg = rawMsg.slice(0, 257) + '...';
    const prefix = [status, code].filter(Boolean).join(' / ');
    return prefix && !rawMsg.includes(prefix) ? `[${prefix}] ${rawMsg}` : rawMsg;
}

function checkDeclarativePermissions(plugin, ctx) {
    const perms = plugin?.permissions || plugin?.manifest?.permissions;
    if (!perms || typeof perms !== 'object') return { allowed: true };

    const { m, isCreator } = ctx;
    if (perms.mainOwner && !ctx?.isMainOwner) {
        return { allowed: false, reason: global.mess?.owner || '🔒 Fitur ini khusus Owner.' };
    }
    if (perms.owner && !isCreator) {
        return { allowed: false, reason: global.mess?.owner || '🔒 Fitur ini khusus Owner.' };
    }
    if (perms.group && !m?.isGroup) {
        return { allowed: false, reason: global.mess?.group || '👥 Fitur ini hanya bisa digunakan di dalam grup.' };
    }
    if (perms.private && m?.isGroup) {
        return { allowed: false, reason: global.mess?.private || '💬 Fitur ini hanya bisa digunakan di chat pribadi.' };
    }
    if (perms.admin && m?.isGroup && !m?.isAdmin && !isCreator) {
        return { allowed: false, reason: global.mess?.admin || '🛡️ Fitur ini khusus Admin Grup.' };
    }
    if (perms.botAdmin && m?.isGroup && !m?.isBotAdmin) {
        return { allowed: false, reason: global.mess?.botAdmin || '⚠️ Jadikan bot sebagai Admin Grup terlebih dahulu.' };
    }
    return { allowed: true };
}

async function runCommandPipeline({
    pluginLoader,
    command,
    ctx
}) {
    const cmdLower = String(command || '').toLowerCase();
    const senderKey = String(ctx?.m?.sender || ctx?.senderNumber || 'unknown');

    // 1. Anti-spam rate limiter & Native/JS spam-signal filter (non-owner)
    if (!ctx?.isCreator) {
        const verdict = spamGuard.check(senderKey, ctx?.body || '', Date.now());
        if (verdict.action === 'rate-limit') {
            const waitSec = Math.max(1, Math.ceil(verdict.retryAfterMs / 1000));
            if (typeof ctx.Reply === 'function') {
                await ctx.Reply(`⏳ Terlalu cepat! Tunggu *${waitSec} detik* sebelum menjalankan command lagi.`).catch(() => {});
            }
            return { executed: false, blockedBy: 'rate-limit' };
        }
        if (verdict.action === 'spam') {
            return { executed: false, blockedBy: 'spam-signal', spamScore: verdict.spamScore };
        }
    }

    // 2. Resolusi metadata plugin untuk deklarasi izin & cooldown (Contract v2)
    const targetPlugin = typeof pluginLoader.getPluginByCommand === 'function'
        ? pluginLoader.getPluginByCommand(cmdLower)
        : (typeof pluginLoader.getLoadedPlugins === 'function'
            ? pluginLoader.getLoadedPlugins().find((p) => Array.isArray(p.commands) && p.commands.includes(cmdLower)) || null
            : null);

    if (targetPlugin) {
        const permCheck = checkDeclarativePermissions(targetPlugin, ctx);
        if (!permCheck.allowed) {
            if (typeof ctx.Reply === 'function' && permCheck.reason) {
                await ctx.Reply(permCheck.reason).catch(() => {});
            }
            return { executed: false, blockedBy: 'permission' };
        }

        const rawCooldown = targetPlugin.cooldownMs ?? targetPlugin.manifest?.cooldownMs;
        const cooldownMs = rawCooldown === 0 ? 0 : Math.max(0, Number(rawCooldown || DEFAULT_COOLDOWN_MS));
        if (!ctx?.isCreator && cooldownMs > 0) {
            const cd = checkCooldown(`cd:${senderKey}:${cmdLower}`, cooldownMs);
            if (cd.active) {
                const waitSec = Math.max(1, Math.ceil(cd.remainingMs / 1000));
                if (typeof ctx.Reply === 'function') {
                    await ctx.Reply(`⏱️ Cooldown aktif untuk \`${ctx.usedPrefix || '.'}${cmdLower}\`. Coba lagi dalam *${waitSec} detik*.`).catch(() => {});
                }
                return { executed: false, blockedBy: 'cooldown' };
            }
        }
    }

    // 3. Kunci eksekusi ganda per pesan (in-flight + post-execution TTL + multi-device echo) + Lifecycle React
    const msgId = ctx?.m?.key?.id;
    const botKey = 'main';
    const chatKey = String(ctx?.m?.chat || 'unknown');
    const bodySig = String(ctx?.body || cmdLower).trim().toLowerCase().slice(0, 120);
    const flightKey = msgId ? `${botKey}:${msgId}:${cmdLower}` : '';
    const bodyDedupKey = `${botKey}:${chatKey}:${senderKey}:${cmdLower}:${bodySig}`;

    if (flightKey) {
        if (inFlightCommands.has(flightKey)) {
            return { executed: false, blockedBy: 'duplicate-in-flight' };
        }
        if (markAndCheckRecent(recentMsgCmdKeys, flightKey, MSG_CMD_DEDUP_TTL_MS)) {
            return { executed: false, blockedBy: 'duplicate-msg-ttl' };
        }
    }
    if (markAndCheckRecent(recentBodyCmdKeys, bodyDedupKey, BODY_CMD_DEDUP_TTL_MS, 1000)) {
        return { executed: false, blockedBy: 'duplicate-echo-ttl' };
    }
    if (flightKey) {
        inFlightCommands.add(flightKey);
    }

    const canReact = Boolean(ctx?.sock?.sendMessage && ctx?.m?.chat && ctx?.m?.key && !ctx?.hasCustomReact);
    let lastPluginReact = null;
    let dispatchCtx = ctx;

    if (canReact) {
        await ctx.sock.sendMessage(ctx.m.chat, { react: { text: '🥶', key: ctx.m.key } }).catch(() => {});
        const origSock = ctx.sock;
        const trackedSock = Object.create(origSock);
        trackedSock.sendMessage = async (jid, content, options) => {
            if (content?.react?.key?.id && content.react.key.id === ctx.m.key.id) {
                const emoji = content.react.text;
                if (emoji === '🥶') return null;
                lastPluginReact = emoji;
            }
            return origSock.sendMessage(jid, content, options);
        };
        dispatchCtx = { ...ctx, sock: trackedSock };
    }

    try {
        const dispatched = await pluginLoader.dispatch(command, dispatchCtx);
        if (dispatched !== false) {
            incCommandsExecuted();
            if (canReact && lastPluginReact !== '✅' && lastPluginReact !== '❌') {
                await ctx.sock.sendMessage(ctx.m.chat, { react: { text: '✅', key: ctx.m.key } }).catch(() => {});
            }
        }
        return { executed: dispatched !== false, dispatched };
    } catch (err) {
        incCommandErrors();
        logError(`Command:${cmdLower}`, err);
        if (ctx?.sock?.sendMessage && ctx?.m?.chat && ctx?.m?.key && lastPluginReact !== '❌') {
            await ctx.sock.sendMessage(ctx.m.chat, { react: { text: '❌', key: ctx.m.key } }).catch(() => {});
        }
        if (typeof ctx.Reply === 'function') {
            const detail = formatReadableError(err);
            await ctx.Reply(`❌ *Gagal menjalankan \`${ctx.usedPrefix || '.'}${cmdLower}\`*
> ◦ *Error :* ${detail}`).catch(() => {});
        }
        return { executed: false, error: err };
    } finally {
        if (flightKey) inFlightCommands.delete(flightKey);
    }
}

export {
    checkDeclarativePermissions,
    runCommandPipeline
};

export default {
    checkDeclarativePermissions,
    runCommandPipeline
};
