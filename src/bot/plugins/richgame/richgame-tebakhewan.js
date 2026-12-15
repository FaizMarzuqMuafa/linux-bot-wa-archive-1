import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebakhewan',
    category: 'richgame',
    commands: ["tebakhewan","maintebakhewan","tbkhwn"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebakhewan');
    }
};
