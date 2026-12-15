import { runRichGame } from './_helper.js';

export default {
    name: 'ttc',
    category: 'richgame',
    commands: ['ttc', 'mainttc', 'ttcma'],

    async execute(ctx) {
        return runRichGame(ctx, 'ttc');
    }
};
