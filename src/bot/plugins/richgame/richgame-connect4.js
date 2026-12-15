import { runRichGame } from './_helper.js';

export default {
    name: 'connect4',
    category: 'richgame',
    commands: ['connect4', 'mainconnect4', 'cnnct4'],

    async execute(ctx) {
        return runRichGame(ctx, 'connect4');
    }
};
