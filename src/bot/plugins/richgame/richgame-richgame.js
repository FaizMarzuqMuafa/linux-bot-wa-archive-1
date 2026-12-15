import { formatCard, RICH_GAMES, RICH_QUIZ_META } from './_helper.js';

export default {
    name: 'richgame',
    category: 'richgame',
    commands: ['richgame', 'mainrichgame', 'rchgm'],

    async execute(ctx) {
        const { Reply, sendSelectList, prefixMgr, usedPrefix } = ctx;

        const p = prefixMgr ? prefixMgr.getDisplayPrefix(global.db?.settings) : usedPrefix;
        const games = Object.values(RICH_GAMES);
        const list = games
            .map((g, i) => `${String(i + 1).padStart(2, '0')}. ${g.emoji} *${g.name}* -> \`${p}${g.key}\`\n    ${g.desc}`)
            .join('\n');

        const quizzes = Object.entries(RICH_QUIZ_META).map(([k, q]) => `${q.emoji} \`${p}${k}\``).join(', ');
        const body = `${list}\n\n*Rich Quiz Interaktif (${Object.keys(RICH_QUIZ_META).length} Kuis):*\n${quizzes}\n\n*Rich Utilities:*\n◦ 📊 \`${p}richping\` (Live Server Monitor HTML)\n◦ 📈 \`${p}richstats\` (Bot Stats Rich Table)\n◦ 🗂️ \`${p}richtable\` (Buat Tabel Meta AI)\n◦ 💻 \`${p}richcode\` (Code Highlight Meta AI)\n◦ ✨ \`${p}richcard\` (Rich Card + Pill Suggestions)`;

        const card = formatCard({
            icon: '🎮',
            title: `RICH GAME CENTER (${games.length} GAMES)`,
            body,
            footer: 'Pilih game dari tombol di bawah atau ketik perintahnya langsung!'
        });

        if (typeof sendSelectList === 'function') {
            await sendSelectList({
                title: 'Pilih Rich HTML Game',
                buttonTitle: '🎮 Mainkan Rich Game',
                captionText: card,
                rows: games.map(g => ({
                    title: `${g.emoji} ${g.name}`,
                    description: g.desc,
                    id: `${p}${g.key}`
                }))
            });
            return true;
        }
        return Reply(card);
    }
};
