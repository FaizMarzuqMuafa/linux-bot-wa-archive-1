import { buildMessageForensics, safeJsonStringify } from '../../../services/messageForensics.js';

export default {
    name: 'forensic',
    category: 'owner',
    commands: ['metadata', 'q', 'parser'],
    permissions: { owner: true },
    desc: 'Inspeksi forensik metadata pesan WhatsApp secara menyeluruh dalam format JSON (owner only)',
    usage: '[--clean] [--file] (reply pesan atau kirim bersama media)',

    async execute(ctx) {
        const { sock, m, args = [], isCreator, Reply } = ctx;
        if (!isCreator) {
            return Reply('Akses ditolak. Fitur forensik metadata mengandung kunci media dan hanya untuk owner.');
        }

        const flags = new Set(args.map((a) => String(a || '').toLowerCase()));
        const includeRawProtobuf = !flags.has('--clean') && !flags.has('--noraw');
        const forceFile = flags.has('--file');

        const targetWrapper = m.quoted ? m.quoted : m;
        const rawTarget = targetWrapper.fakeObj || {
            key: targetWrapper.key,
            message: targetWrapper.message,
            messageTimestamp: targetWrapper.messageTimestamp,
            pushName: targetWrapper.pushName,
            participant: targetWrapper.participant,
            status: targetWrapper.status,
            userReceipt: targetWrapper.userReceipt,
            verifiedBizName: targetWrapper.verifiedBizName,
            messageStubType: targetWrapper.messageStubType,
            messageStubParameters: targetWrapper.messageStubParameters
        };

        const forensicReport = await buildMessageForensics(sock, rawTarget, {
            includeRawProtobuf
        });

        const jsonString = safeJsonStringify(forensicReport, 2);
        const stanzaId = rawTarget?.key?.id || Date.now();

        if (forceFile || jsonString.length > 3800) {
            const summaryLines = [
                `*FORENSIC METADATA REPORT*`,
                `• Stanza ID: \`${stanzaId}\``,
                `• Platform: ${forensicReport.stanzaForensics.forensicSignature}`,
                `• Core Type: \`${forensicReport.protobufStructure.coreMessageType}\``,
                `• Wrapper: ${
                    forensicReport.protobufStructure.wrapperChain.length
                        ? forensicReport.protobufStructure.wrapperChain.join(' -> ')
                        : 'None (Direct)'
                }`,
                `• Total Ukuran JSON: ${jsonString.length.toLocaleString('id-ID')} karakter`
            ].join('\n');

            await sock.sendMessage(
                m.chat,
                {
                    document: Buffer.from(jsonString, 'utf-8'),
                    mimetype: 'application/json',
                    fileName: `forensic-${stanzaId}.json`,
                    caption: summaryLines
                },
                { quoted: m }
            );
            return;
        }

        await sock.sendMessage(
            m.chat,
            { text: '```json\n' + jsonString + '\n```' },
            { quoted: m }
        );
    }
};
