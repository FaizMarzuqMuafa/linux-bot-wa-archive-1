import { runRichQuiz } from './_helper.js';

export default {
    name: 'caklontong',
    category: 'richgame',
    commands: ["caklontong","maincaklontong","cklnng"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'caklontong');
    }
};
