import { runRichQuiz } from './_helper.js';

export default {
    name: 'tekateki',
    category: 'richgame',
    commands: ["tekateki","maintekateki","tktk83c"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tekateki');
    }
};
