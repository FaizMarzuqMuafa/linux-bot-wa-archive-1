import '../../settings.js';
import chalk from 'chalk';
import * as botCtx from './context.js';
import { getContentType } from './baileys.js';
import * as statusStore from '../services/status-store.js';
import * as antiDelCall from '../services/antidelete-anticall.js';
import * as coreMetrics from './metrics.js';
import * as coreLogger from './logger.js';
import { markMessageProcessed } from './runtime-state.js';
import {
  isSenderOwner,
  recordLidMapping,
  recordLidPair,
  LoadDataBase,
  Solving,
  Serialize,
  hydrateLidCache,
  resolveLidToPhone,
  resolvePhoneToLid,
  isLikelyLidNumber
} from './serializer.js';
import { runGroupModeration } from './moderation.js';

function extractLogPreview(msg, mType) {
  try {
    const content = msg?.message?.[mType] || msg?.message || {};
    const raw =
      (typeof msg?.message?.conversation === 'string' && msg.message.conversation) ||
      content?.text ||
      content?.caption ||
      content?.selectedDisplayText ||
      content?.selectedButtonId ||
      content?.title ||
      content?.name ||
      content?.fileName ||
      '';
    if (!raw) return '';
    return String(raw).replace(/\s+/g, ' ').trim();
  } catch (_) {
    return '';
  }
}

function logIncomingMessage(sock, msg, mType) {
  coreMetrics.incMessagesIn();
  try {
    const remoteJid = String(msg?.key?.remoteJid || '-');
    const scope = remoteJid === 'status@broadcast'
      ? 'STATUS'
      : remoteJid.endsWith('@g.us')
        ? 'GROUP'
        : remoteJid.endsWith('@newsletter')
          ? 'CHANNEL'
          : remoteJid.endsWith('@broadcast')
            ? 'BROADCAST'
            : 'PRIVATE';
    const rawSender = msg?.key?.participant || msg?.participant || remoteJid;
    const senderNum = String(rawSender).split('@')[0].split(':')[0];
    const senderLabel = msg?.pushName ? `${msg.pushName} (${senderNum})` : senderNum;
    const botTag = 'Main';
    const preview = extractLogPreview(msg, mType);
    const kind = mType || (msg?.message ? 'message' : 'stub');
    const headerPlain = `[MSG][${botTag}][${scope}] ${senderLabel} -> ${remoteJid} [${kind}]`;
    const maxPreviewLen = Math.max(0, 800 - headerPlain.length - 2);
    let shownPreview = preview;
    if (shownPreview && shownPreview.length > maxPreviewLen) {
      shownPreview = maxPreviewLen > 3 ? shownPreview.slice(0, maxPreviewLen - 3) + '...' : '';
    }
    const scopeColorMap = {
      GROUP: '#38BDF8',
      PRIVATE: '#A78BFA',
      CHANNEL: '#F472B6',
      STATUS: '#FFD166',
      BROADCAST: '#FB923C'
    };
    const scopeHex = scopeColorMap[scope] || '#38BDF8';
    const coloredLine =
      chalk.hex('#94A3B8').bold('[MSG]') +
      chalk.hex('#06D6A0').bold(`[${botTag}]`) +
      chalk.hex(scopeHex).bold(`[${scope}]`) + ' ' +
      chalk.white.bold(senderLabel) + ' ' +
      chalk.hex('#475569')('->') + ' ' +
      chalk.hex('#38BDF8')(remoteJid) + ' ' +
      chalk.hex('#FFD166')(`[${kind}]`) +
      (shownPreview ? chalk.hex('#94A3B8')(': ') + chalk.hex('#E2E8F0')(shownPreview) : '');
    console.log(coloredLine);
  } catch (_) {}
}

async function MessagesUpsert(sock, message, store) {
  const incomingList = Array.isArray(message?.messages) ? message.messages.filter(Boolean) : [];
  if (incomingList.length === 0) return;
  if (incomingList.length === 1) {
    return processSingleUpsert(sock, message, incomingList[0], store);
  }
  await Promise.allSettled(incomingList.map((msg) => processSingleUpsert(sock, message, msg, store)));
}

async function processSingleUpsert(sock, message, msg, store) {
  return botCtx.runWithBotContext(sock, async () => {
    try {
      if (!msg || !msg.key || !msg.key.remoteJid) return;
      if (global.sentKeys && global.sentKeys.has(msg.key?.id)) return;
      const remoteJid = msg.key.remoteJid;

      if (!message?._isInteractiveSynthetic && message?.type === 'append') {
        const tsSec = Number(msg.messageTimestamp || 0);
        if (tsSec > 0 && (Date.now() / 1000 - tsSec) > 60) return;
      }

      if (msg.key.id && !message?._isInteractiveSynthetic) {
        const dedupKey = `main:${msg.key.id}`;
        if (markMessageProcessed(dedupKey, 2000)) return;
      }

      const type = msg.message ? (getContentType(msg.message) || Object.keys(msg.message)[0]) : '';
      logIncomingMessage(sock, msg, type);

      if (remoteJid === 'status@broadcast') {
        try { statusStore.captureStatus(sock, msg, store); } catch (_) {}
        if (global.db?.settings?.readsw === true) {
          await sock.readMessages([msg.key]).catch(() => {});
        }
        if (global.db?.settings?.autoreactsw && !msg.key.fromMe) {
          const emoji = typeof global.db?.settings?.autoreactsw === 'string' ? global.db.settings.autoreactsw : '❤️';
          const participant = msg.key.participant || msg.participant;
          if (participant) {
            await sock.sendMessage('status@broadcast', { react: { text: emoji, key: msg.key } }, { statusJidList: [participant, sock.user?.id].filter(Boolean) }).catch(() => {});
          }
        }
        return;
      }
      if (!msg.message) return;

      if (global.db?.settings?.autoread === true && !msg.key.fromMe) {
        sock.readMessages([msg.key]).catch(() => {});
      }
      if (global.db?.settings?.autotyping === true && !msg.key.fromMe) {
        sock.sendPresenceUpdate('composing', remoteJid).catch(() => {});
      }

      const m = await Serialize(sock, msg, store);

      try {
        const wasRevoke = await antiDelCall.checkProtocolRevokeOnUpsert(sock, msg, m);
        if (wasRevoke) return;
        antiDelCall.recordIncomingForAntiDelete(sock, m, msg);
      } catch (_) {}

      const isOwnerOrBot = isSenderOwner(m, sock);
      if (m.sender && Array.isArray(global.db?.settings?.bannedUsers) && global.db.settings.bannedUsers.includes(m.sender) && !isOwnerOrBot) {
        return;
      }
      if (m.isBaileys && !isOwnerOrBot) return;
      if (!sock.public && !isOwnerOrBot) return;

      const blocked = await runGroupModeration(sock, m, isOwnerOrBot);
      if (blocked) return;

      const { default: commandHandler } = await import('../handlers/command.js');
      await commandHandler(sock, m, message, store);

    } catch (e) {
      coreLogger.logError('MessageUpsert', e);
      throw e;
    }
  });
}

export {
  LoadDataBase,
  MessagesUpsert,
  Solving,
  Serialize,
  recordLidMapping,
  recordLidPair,
  hydrateLidCache,
  resolveLidToPhone,
  resolvePhoneToLid,
  isLikelyLidNumber
};

export default {
  LoadDataBase,
  MessagesUpsert,
  Solving,
  Serialize,
  recordLidMapping,
  recordLidPair,
  hydrateLidCache,
  resolveLidToPhone,
  resolvePhoneToLid,
  isLikelyLidNumber
};
