import { formatCard } from '../../../utils/formatter.js';
import menuRegistry from '../../../services/menu-registry.js';

export default {
    name: 'carifitur',
    category: 'tools',
    commands: ['carifitur', 'alatcarifitur', 'crftr'],

    async execute(ctx) {
        const { text, Reply, usedPrefix, validCommandsList } = ctx;

        const q = String(text || '').trim().toLowerCase();
        if (!q) {
            return Reply(formatCard({
                icon: '🔍',
                title: 'CARI FITUR',
                body: `Temukan fitur bot tanpa harus bingung.\n\n`
                    + `◦ \`${usedPrefix}carifitur <kata kunci>\`\n\n`
                    + `Contoh:\n◦ \`${usedPrefix}carifitur lid\`\n◦ \`${usedPrefix}carifitur download\``
            }));
        }

        let results = [];
        try { results = menuRegistry.searchFeatures(q) || []; } catch (_) { results = []; }
        if (!results.length) {
            results = (validCommandsList || [])
                .filter((c) => c.includes(q))
                .map((c) => ({ command: c, category: 'Lainnya' }));
        }
        results = results.slice(0, 60);
        if (!results.length) {
            return Reply(`❌ Tidak ada fitur yang cocok dengan kata kunci *${q}*.`);
        }

        // Kelompokkan per kategori (grub) lalu urutkan abjad agar hasilnya rapi & mudah dibaca.
        const byCategory = new Map();
        for (const item of results) {
            const cat = item.category || 'Lainnya';
            if (!byCategory.has(cat)) byCategory.set(cat, new Set());
            byCategory.get(cat).add(item.command);
        }
        const body = [...byCategory.keys()].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }))
            .map((cat) => {
                const cmds = [...byCategory.get(cat)].sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }));
                return `⌜ ${cat} ⌟\n${cmds.map((c) => `> ◦ \`${usedPrefix}${c}\``).join('\n')}`;
            })
            .join('\n\n');

        return Reply(formatCard({
            icon: '🔍',
            title: `HASIL CARI FITUR "${q.toUpperCase()}" (${results.length})`,
            body
        }));
    }
};
