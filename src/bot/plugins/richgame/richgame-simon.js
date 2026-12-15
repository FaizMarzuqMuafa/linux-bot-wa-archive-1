import { runRichGame } from './_helper.js';

export default {
    name: 'simon',
    category: 'richgame',
    commands: ['simon', 'mainsimon', 'smn'],

    async execute(ctx) {
        return runRichGame(ctx, 'simon');
    }
};
